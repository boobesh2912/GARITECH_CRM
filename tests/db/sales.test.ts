import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { admin, asUser, createTeam, pool, rejects, type Team } from './helpers'

let t: Team

async function createLead(user: string, fields: Record<string, unknown>) {
  const cols = Object.keys(fields)
  const vals = Object.values(fields)
  const rows = await asUser<{ id: string }>(
    user,
    `insert into public.leads (${cols.join(', ')}, created_by) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}, $${cols.length + 1}) returning id`,
    [...vals, user],
  )
  return rows[0].id
}

beforeAll(async () => {
  t = await createTeam()
})
afterAll(async () => {
  await pool.end()
})

describe('lead creation and visibility', () => {
  it('sales interns can create leads owned by themselves only', async () => {
    const id = await createLead(t.salesA, { business_name: 'Mylapore Dental Care', owner_id: t.salesA, city: 'Chennai' })
    const hist = await admin(`select * from public.lead_assignments where lead_id = $1`, [id])
    expect(hist).toHaveLength(1)
    expect(hist[0].to_owner_id).toBe(t.salesA)

    await rejects(createLead(t.salesA, { business_name: 'X', owner_id: t.salesB }), /only assign new leads to yourself/)
    await rejects(
      asUser(t.salesA, `insert into public.leads (business_name, created_by) values ('Spoof', $1)`, [t.salesB]),
      /row-level security|created_by/,
    )
  })

  it('leads are shared with sales users but hidden from the content intern', async () => {
    const id = await createLead(t.salesA, { business_name: 'Shared Clinic', owner_id: t.salesA })
    expect(await asUser(t.salesB, `select id from public.leads where id = $1`, [id])).toHaveLength(1)
    expect(await asUser(t.content, `select id from public.leads where id = $1`, [id])).toHaveLength(0)
    expect(await asUser(t.content, `select * from public.call_activities`)).toHaveLength(0)
    await rejects(createLead(t.content, { business_name: 'Nope' }), /row-level security/)
  })

  it('a non-owner cannot edit lead details; the owner can', async () => {
    const id = await createLead(t.salesA, { business_name: 'Owner Only', owner_id: t.salesA })
    await asUser(t.salesB, `update public.leads set notes = 'B edit' where id = $1`, [id])
    expect((await admin(`select notes from public.leads where id = $1`, [id]))[0].notes).toBeNull()
    await asUser(t.salesA, `update public.leads set notes = 'A edit' where id = $1`, [id])
    expect((await admin(`select notes from public.leads where id = $1`, [id]))[0].notes).toBe('A edit')
  })

  it('leads cannot be deleted, and only permitted users can archive', async () => {
    const id = await createLead(t.salesA, { business_name: 'Archive Me', owner_id: t.salesA })
    await rejects(asUser(t.founder, `delete from public.leads where id = $1`, [id]), /permission denied/)
    await rejects(asUser(t.salesA, `update public.leads set archived_at = now() where id = $1`, [id]), /permission to archive/)
    await asUser(t.founder, `update public.leads set archived_at = now() where id = $1`, [id])
    const [l] = await admin(`select archived_by from public.leads where id = $1`, [id])
    expect(l.archived_by).toBe(t.founder)
  })
})

describe('duplicate detection', () => {
  it('matches phone variants, email, website domain and name + city', async () => {
    const id = await createLead(t.salesA, {
      business_name: 'Dr. Priya’s Nutrition Clinic', city: 'Chennai', phone: '+91 98400 12345',
      email: 'Hello@PriyaNutrition.in', website: 'https://www.priyanutrition.in/about', owner_id: t.salesA,
    })
    const cases: Array<[string, unknown[], string]> = [
      ['phone', [null, null, '098400-12345', null, null], 'phone'],
      ['email', [null, null, null, 'hello@priyanutrition.in', null], 'email'],
      ['website', [null, null, null, null, 'priyanutrition.in'], 'website'],
      ['name', ['dr priyas nutrition clinic', 'chennai', null, null, null], 'name_location'],
    ]
    for (const [, args, reason] of cases) {
      const rows = await asUser<{ id: string; match_reasons: string[] }>(
        t.salesB, `select * from public.find_lead_duplicates($1, $2, $3, $4, $5)`, args)
      const hit = rows.find((r) => r.id === id)
      expect(hit, reason).toBeTruthy()
      expect(hit!.match_reasons).toContain(reason)
    }
    const none = await asUser(t.salesB, `select * from public.find_lead_duplicates('Totally Different', 'Madurai', '9000000000')`)
    expect(none.find((r) => r.id === id)).toBeUndefined()
    // Same name in a different city is not flagged.
    const other = await asUser(t.salesB, `select * from public.find_lead_duplicates('Dr Priyas Nutrition Clinic', 'Coimbatore')`)
    expect(other.find((r) => r.id === id)).toBeUndefined()
  })

  it('duplicates are allowed but the decision is recorded', async () => {
    const a = await createLead(t.salesA, { business_name: 'Twin Clinic', phone: '9876543210', owner_id: t.salesA })
    const b = await createLead(t.salesB, { business_name: 'Twin Clinic Branch', phone: '9876543210', owner_id: t.salesB })
    await asUser(t.salesB, `insert into public.lead_duplicate_decisions (lead_id, matched_lead_ids, match_reasons, decided_by) values ($1, $2, '{phone}', $3)`, [b, [a], t.salesB])
    expect(await admin(`select * from public.lead_duplicate_decisions where lead_id = $1`, [b])).toHaveLength(1)
  })

  it('batch import check returns matches per row', async () => {
    await createLead(t.salesA, { business_name: 'Import Match', phone: '9111111111', owner_id: t.salesA })
    const rows = await asUser<{ row_index: number; matches: unknown[] }>(t.salesA, `select * from public.check_import_duplicates($1)`, [
      JSON.stringify([{ business_name: 'Brand New' }, { business_name: 'x', phone: '+919111111111' }]),
    ])
    expect(rows[0].matches).toHaveLength(0)
    expect(rows[1].matches.length).toBeGreaterThan(0)
  })
})

describe('call logging', () => {
  it('each attempt is an independent record; retries with the same client_ref are idempotent', async () => {
    const lead = await createLead(t.salesA, { business_name: 'Call Target', owner_id: t.salesA })
    const ref = randomUUID()
    const [first] = await asUser<{ log_call: string }>(t.salesA, `select public.log_call($1, 'not_answered', p_client_ref => $2)`, [lead, ref])
    const [retry] = await asUser<{ log_call: string }>(t.salesA, `select public.log_call($1, 'not_answered', p_client_ref => $2)`, [lead, ref])
    expect(retry.log_call).toBe(first.log_call)
    await asUser(t.salesA, `select public.log_call($1, 'busy')`, [lead])
    const calls = await admin(`select * from public.call_activities where lead_id = $1`, [lead])
    expect(calls).toHaveLength(2)
    expect((await admin(`select last_contacted_at from public.leads where id = $1`, [lead]))[0].last_contacted_at).not.toBeNull()
  })

  it('another intern can log a call on a shared lead but cannot move its stage', async () => {
    const lead = await createLead(t.salesA, { business_name: 'Stage Guard', owner_id: t.salesA })
    await asUser(t.salesB, `select public.log_call($1, 'connected')`, [lead])
    await rejects(asUser(t.salesB, `select public.log_call($1, 'interested', p_new_stage => 'interested')`, [lead]), /cannot change the stage/)
    await asUser(t.salesA, `select public.log_call($1, 'interested', p_new_stage => 'interested')`, [lead])
    const hist = await admin(`select from_stage, to_stage from public.lead_stage_history where lead_id = $1 order by created_at`, [lead])
    expect(hist.map((h) => h.to_stage)).toEqual(['new', 'interested'])
  })

  it('calls cannot be inserted, edited or deleted directly', async () => {
    const lead = await createLead(t.salesA, { business_name: 'Immutable', owner_id: t.salesA })
    await rejects(asUser(t.salesA, `insert into public.call_activities (lead_id, caller_id, outcome_key) values ($1, $2, 'connected')`, [lead, t.salesA]), /permission denied/)
    await rejects(asUser(t.founder, `delete from public.call_activities`), /permission denied/)
    await rejects(asUser(t.founder, `update public.call_activities set outcome_key = 'interested'`), /permission denied/)
  })

  it('content interns cannot log calls', async () => {
    const lead = await createLead(t.salesA, { business_name: 'No Content Calls', owner_id: t.salesA })
    await rejects(asUser(t.content, `select public.log_call($1, 'connected')`, [lead]), /permission to log calls/)
  })

  it('do-not-contact outcome flags the lead; rejection reason is stored only where asked', async () => {
    const lead = await createLead(t.salesA, { business_name: 'DNC', owner_id: t.salesA })
    const [{ id: reason }] = await admin(`select id from public.lookup_values where kind = 'rejection_reason' and label = 'Budget concern'`)
    await asUser(t.salesA, `select public.log_call($1, 'not_interested', p_rejection_reason_id => $2)`, [lead, reason])
    await asUser(t.salesA, `select public.log_call($1, 'do_not_contact', p_rejection_reason_id => $2)`, [lead, reason])
    const calls = await admin(`select outcome_key, rejection_reason_id from public.call_activities where lead_id = $1 order by created_at`, [lead])
    expect(calls[0].rejection_reason_id).toBe(reason)
    expect(calls[1].rejection_reason_id).toBeNull()
    expect((await admin(`select do_not_contact from public.leads where id = $1`, [lead]))[0].do_not_contact).toBe(true)
  })
})

describe('follow-ups and reassignment', () => {
  it('a call can create a follow-up that updates the lead next follow-up date', async () => {
    const lead = await createLead(t.salesA, { business_name: 'Follow Me', owner_id: t.salesA })
    await asUser(t.salesA, `select public.log_call($1, 'call_back', p_follow_up_at => now() + interval '1 day', p_next_action => 'Call after lunch')`, [lead])
    const [fu] = await admin(`select * from public.follow_ups where lead_id = $1`, [lead])
    expect(fu.owner_id).toBe(t.salesA)
    expect(fu.note).toBe('Call after lunch')
    const [l] = await admin(`select next_follow_up_at from public.leads where id = $1`, [lead])
    expect(new Date(l.next_follow_up_at).getTime()).toBe(new Date(fu.due_at).getTime())
  })

  it('reschedule keeps history; others cannot complete my follow-up', async () => {
    const lead = await createLead(t.salesA, { business_name: 'Reschedule', owner_id: t.salesA })
    const [{ id }] = await asUser(t.salesA, `insert into public.follow_ups (lead_id, owner_id, created_by, due_at) values ($1, $2, $2, now() - interval '1 hour') returning id`, [lead, t.salesA])
    await rejects(asUser(t.salesB, `select public.complete_follow_up($1)`, [id]), /your own/)
    const [{ reschedule_follow_up: newId }] = await asUser(t.salesA, `select public.reschedule_follow_up($1, now() + interval '2 days', 'Asked to call Monday')`, [id])
    const rows = await admin(`select id, status, rescheduled_from from public.follow_ups where lead_id = $1 order by created_at`, [lead])
    expect(rows.map((r) => r.status)).toEqual(['rescheduled', 'pending'])
    expect(rows[1].rescheduled_from).toBe(id)
    await asUser(t.founder, `select public.complete_follow_up($1, 'Done by founder')`, [newId])
    await rejects(asUser(t.salesA, `select public.complete_follow_up($1)`, [newId]), /already closed/)
    await rejects(asUser(t.salesA, `update public.follow_ups set status = 'completed' where id = $1`, [id]), /permission denied/)
  })

  it('interns cannot assign follow-ups to others', async () => {
    const lead = await createLead(t.salesA, { business_name: 'FU Assign', owner_id: t.salesA })
    await rejects(asUser(t.salesA, `insert into public.follow_ups (lead_id, owner_id, created_by, due_at) values ($1, $2, $3, now())`, [lead, t.salesB, t.salesA]), /row-level security/)
  })

  it('only permitted users reassign; history and pending follow-ups move with the lead', async () => {
    const lead = await createLead(t.salesA, { business_name: 'Reassign Me', owner_id: t.salesA })
    await asUser(t.salesA, `insert into public.follow_ups (lead_id, owner_id, created_by, due_at) values ($1, $2, $2, now() + interval '1 day')`, [lead, t.salesA])
    await rejects(asUser(t.salesA, `select public.assign_lead($1, $2)`, [lead, t.salesB]), /permission to reassign/)
    await rejects(asUser(t.salesA, `update public.leads set owner_id = $2 where id = $1`, [lead, t.salesB]), /permission to reassign/)
    await asUser(t.founder, `select public.assign_lead($1, $2, 'Better language fit')`, [lead, t.salesB])
    const hist = await admin(`select from_owner_id, to_owner_id, assigned_by, note from public.lead_assignments where lead_id = $1 order by created_at`, [lead])
    expect(hist).toHaveLength(2)
    expect(hist[1]).toMatchObject({ from_owner_id: t.salesA, to_owner_id: t.salesB, assigned_by: t.founder, note: 'Better language fit' })
    const [fu] = await admin(`select owner_id from public.follow_ups where lead_id = $1`, [lead])
    expect(fu.owner_id).toBe(t.salesB)
    const audit = await admin(`select * from public.audit_logs where entity_id = $1 and action = 'lead.reassigned'`, [lead])
    expect(audit).toHaveLength(1)
  })

  it('interns may claim an unowned lead', async () => {
    const [{ id }] = await asUser(t.founder, `insert into public.leads (business_name, created_by) values ('Unowned', $1) returning id`, [t.founder])
    await asUser(t.salesB, `select public.assign_lead($1, $2)`, [id, t.salesB])
    expect((await admin(`select owner_id from public.leads where id = $1`, [id]))[0].owner_id).toBe(t.salesB)
    await rejects(asUser(t.salesA, `select public.assign_lead($1, $2)`, [id, t.salesA]), /permission to reassign/)
  })
})

describe('dashboard metrics', () => {
  it('separates attempts, unique leads and connected calls', async () => {
    const from = new Date(Date.now() - 3_600_000).toISOString()
    const to = new Date(Date.now() + 3_600_000).toISOString()
    const metrics = async () =>
      (await asUser(t.salesA, `select public.dashboard_metrics($1, $2, $3) as m`, [from, to, t.salesA]))[0].m.calls
    const before = await metrics()
    const l1 = await createLead(t.salesA, { business_name: 'Metric 1', owner_id: t.salesA })
    const l2 = await createLead(t.salesA, { business_name: 'Metric 2', owner_id: t.salesA })
    await asUser(t.salesA, `select public.log_call($1, 'not_answered')`, [l1])
    await asUser(t.salesA, `select public.log_call($1, 'busy')`, [l1])
    await asUser(t.salesA, `select public.log_call($1, 'interested')`, [l1])
    await asUser(t.salesA, `select public.log_call($1, 'meeting_booked')`, [l2])
    const after = await metrics()
    const delta = Object.fromEntries(
      ['attempts', 'unique_leads', 'connected', 'not_connected', 'interested_leads', 'meetings_booked'].map((k) => [k, after[k] - before[k]]))
    expect(delta).toEqual({ attempts: 4, unique_leads: 2, connected: 2, not_connected: 2, interested_leads: 2, meetings_booked: 1 })
  })

  it('team metrics need permission; personal metrics do not', async () => {
    const from = new Date(Date.now() - 86_400_000).toISOString()
    const to = new Date(Date.now() + 60_000).toISOString()
    await rejects(asUser(t.salesA, `select public.dashboard_metrics($1, $2)`, [from, to]), /own metrics/)
    await rejects(asUser(t.salesA, `select public.dashboard_metrics($1, $2, $3)`, [from, to, t.salesB]), /own metrics/)
    const [{ dashboard_metrics: team }] = await asUser(t.founder, `select public.dashboard_metrics($1, $2)`, [from, to])
    expect(team.calls.attempts).toBeGreaterThan(0)
    expect(team.by_employee.length).toBeGreaterThan(0)
    const [{ dashboard_metrics: content }] = await asUser(t.content, `select public.dashboard_metrics($1, $2, $3)`, [from, to, t.content])
    expect(content.calls.attempts).toBe(0)
    await rejects(asUser(t.salesA, `select * from public.employee_performance($1, $2)`, [from, to]), /permission/)
    const perf = await asUser(t.founder, `select * from public.employee_performance($1, $2)`, [from, to])
    const a = perf.find((r) => r.profile_id === t.salesA)
    expect(a).toBeDefined()
    expect(Number(a!.call_attempts)).toBeGreaterThanOrEqual(4)
  })
})

describe('shared website domains', () => {
  it('Google Maps / social links are not treated as a "same website" duplicate', async () => {
    const [{ a, b, c }] = await admin(`select public.normalize_domain('https://www.google.com/maps/place/?q=place_id:X') a, public.normalize_domain('https://instagram.com/foo') b, public.normalize_domain('https://www.acme-clinic.in/about') c`)
    expect(a).toBeNull(); expect(b).toBeNull(); expect(c).toBe('acme-clinic.in')
    const [{ d, e }] = await admin(`select public.normalize_domain('NO WEBSITE') d, public.normalize_domain('NO WEBSITE (social only) https://x.com') e`)
    expect(d).toBeNull(); expect(e).toBeNull()
  })
})

describe('lead category overview', () => {
  it('counts by category for the caller and requires a signed-in user', async () => {
    const rows = await asUser(t.salesA, `select * from public.lead_category_overview('call')`)
    expect(Array.isArray(rows)).toBe(true)
    await rejects(asUser(null, `select * from public.lead_category_overview('call')`), /permission denied/)
  })
})
