import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { admin, asUser, createTeam, pool, rejects, type Team } from './helpers'

let t: Team
const lead = async (name: string) =>
  (await admin<{ id: string }>(`insert into public.leads (business_name, stage_key, created_by) values ($1, 'ready_to_call', $2) returning id`, [name, t.founder]))[0].id
const call = async (leadId: string, caller: string, outcome: string, next?: string, at?: string) =>
  (await admin<{ id: string }>(`insert into public.call_activities (lead_id, caller_id, outcome_key, next_action, called_at) values ($1,$2,$3,$4,coalesce($5::timestamptz, now())) returning id`, [leadId, caller, outcome, next ?? null, at ?? null]))[0].id

beforeAll(async () => { t = await createTeam() })
afterAll(async () => { await pool.end() })

describe('leads remember their last call', () => {
  it('updates on new calls but not on back-dated ones', async () => {
    const l = await lead('Last call A')
    await call(l, t.salesA, 'not_answered')
    await call(l, t.salesB, 'connected')
    await call(l, t.salesA, 'not_answered', undefined, new Date(Date.now() - 5 * 86400000).toISOString())
    const [r] = await admin(`select last_caller_id, last_call_outcome from public.leads where id = $1`, [l])
    expect(r).toMatchObject({ last_caller_id: t.salesB, last_call_outcome: 'connected' })
  })
})

describe('action inbox', () => {
  it('lists requests, most urgent first, and can be marked done by those with leads.edit_all', async () => {
    const a = await lead('Inbox pricing'); const b = await lead('Inbox callback'); const c = await lead('Inbox plain')
    const cb = await call(b, t.salesA, 'call_back')
    const pr = await call(a, t.salesA, 'requested_pricing', 'send pricing PDF')
    await call(c, t.salesA, 'not_answered')
    const rows = await asUser(t.founder, `select call_id, urgency from public.action_inbox('open')`)
    const ids = rows.map((r) => r.call_id)
    expect(ids).toContain(pr); expect(ids).toContain(cb)
    expect(ids.indexOf(pr)).toBeLessThan(ids.indexOf(cb))
    await rejects(asUser(t.salesA, `select * from public.action_inbox('open')`), /permission/)
    await rejects(asUser(t.salesA, `select public.mark_call_actioned($1)`, [pr]), /permission/)
    await asUser(t.founder, `select public.mark_call_actioned($1, 'sent on WhatsApp')`, [pr])
    expect((await asUser(t.founder, `select call_id from public.action_inbox('open')`)).map((r) => r.call_id)).not.toContain(pr)
    expect((await asUser(t.founder, `select call_id from public.action_inbox('done')`)).map((r) => r.call_id)).toContain(pr)
    await asUser(t.founder, `select public.reopen_call_action($1)`, [pr])
    expect((await asUser(t.founder, `select call_id from public.action_inbox('open')`)).map((r) => r.call_id)).toContain(pr)
  })

  it('a newer call on the same lead supersedes the older request', async () => {
    const l = await lead('Inbox superseded')
    const old = await call(l, t.salesA, 'requested_portfolio')
    await call(l, t.salesA, 'not_answered')
    expect((await asUser(t.founder, `select call_id from public.action_inbox('open')`)).map((r) => r.call_id)).not.toContain(old)
  })
})

describe('team_call_summary', () => {
  it('counts calls per person per day and needs reports.view', async () => {
    const l = await lead('Summary A')
    await call(l, t.salesA, 'connected'); await call(l, t.salesA, 'not_answered')
    await admin(`insert into public.attendance_sessions (profile_id, checked_in_at, checked_out_at) values ($1, now() - interval '2 hours', now() - interval '1 hour')`, [t.salesA])
    const rows = await asUser(t.founder, `select * from public.team_call_summary(now() - interval '1 day', now() + interval '1 day', $1)`, [t.salesA])
    expect(rows.length).toBeGreaterThan(0)
    expect(Number(rows[0].calls)).toBeGreaterThanOrEqual(2)
    expect(rows[0].first_check_in).not.toBeNull()
    await rejects(asUser(t.salesA, `select * from public.team_call_summary(now() - interval '1 day', now())`), /permission/)
  })
})
