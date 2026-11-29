import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { admin, asUser, createTeam, pool, rejects, type Team } from './helpers'

let t: Team
async function prospect(user: string, name: string, url: string | null, extra = '') {
  const [{ id }] = await asUser<{ id: string }>(user,
    `insert into public.leads (business_name, contact_person, linkedin_url, channel, stage_key, owner_id, created_by${extra ? ', ' + extra.split('=')[0] : ''})
     values ($1, $1, $2, 'linkedin', 'li_found', $3, $3${extra ? ', ' + extra.split('=')[1] : ''}) returning id`, [name, url, user])
  return id
}

beforeAll(async () => { t = await createTeam() })
afterAll(async () => { await pool.end() })

describe('linkedin prospects', () => {
  it('normalises profile URLs and flags duplicates by URL', async () => {
    const id = await prospect(t.salesA, 'Dr Asha Menon', 'https://www.linkedin.com/in/asha-menon/?utm=x')
    for (const variant of ['http://linkedin.com/in/ASHA-menon', 'in.linkedin.com/in/asha-menon/', 'https://www.linkedin.com/in/asha-menon?trk=abc']) {
      const rows = await asUser<{ id: string; match_reasons: string[] }>(t.salesB, `select * from public.find_lead_duplicates(p_linkedin => $1)`, [variant])
      expect(rows.find((r) => r.id === id)?.match_reasons, variant).toContain('linkedin')
    }
    const none = await asUser(t.salesB, `select * from public.find_lead_duplicates(p_linkedin => 'linkedin.com/in/someone-else')`)
    expect(none.find((r) => r.id === id)).toBeUndefined()
    const batch = await asUser<{ matches: unknown[] }>(t.salesB, `select * from public.check_import_duplicates($1)`, [JSON.stringify([{ business_name: 'x', linkedin: 'linkedin.com/in/asha-menon' }])])
    expect(batch[0]!.matches).toHaveLength(1)
  })

  it('channel and stages: LinkedIn stages are LinkedIn-only; calling stages stay call-only', async () => {
    const st = await admin(`select key, channels from public.pipeline_stages where key in ('li_found','li_replied','ready_to_call','interested')`)
    const by = Object.fromEntries(st.map((s) => [s.key, s.channels]))
    expect(by.li_found).toEqual(['linkedin']); expect(by.ready_to_call).toEqual(['call']); expect(by.interested.sort()).toEqual(['call', 'linkedin'])
    await rejects(admin(`insert into public.leads (business_name, channel, created_by) values ('x', 'fax', $1)`, [t.founder]), /check constraint/)
  })
})

describe('log_outreach', () => {
  it('records the touch, moves the stage, schedules a follow-up, is idempotent', async () => {
    const lead = await prospect(t.salesA, 'Outreach Target', 'linkedin.com/in/outreach-target')
    const ref = randomUUID()
    const [a] = await asUser<{ log_outreach: string }>(t.salesA, `select public.log_outreach($1, 'connection_request', p_new_stage => 'li_request_sent', p_follow_up_at => now() + interval '4 days', p_client_ref => $2)`, [lead, ref])
    const [b] = await asUser<{ log_outreach: string }>(t.salesA, `select public.log_outreach($1, 'connection_request', p_new_stage => 'li_request_sent', p_client_ref => $2)`, [lead, ref])
    expect(b.log_outreach).toBe(a.log_outreach)
    await asUser(t.salesA, `select public.log_outreach($1, 'connection_accepted', p_new_stage => 'li_connected')`, [lead])
    const [l] = await admin(`select stage_key, last_contacted_at, next_follow_up_at from public.leads where id = $1`, [lead])
    expect(l.stage_key).toBe('li_connected'); expect(l.last_contacted_at).not.toBeNull(); expect(l.next_follow_up_at).not.toBeNull()
    expect(await admin(`select 1 from public.outreach_activities where lead_id = $1`, [lead])).toHaveLength(2)
    // call metrics must NOT include LinkedIn touches
    expect(await admin(`select 1 from public.call_activities where lead_id = $1`, [lead])).toHaveLength(0)
  })

  it('permissions: content intern cannot log; non-owner cannot move stage; no direct writes', async () => {
    const lead = await prospect(t.salesA, 'Guarded', null)
    await rejects(asUser(t.content, `select public.log_outreach($1, 'message_sent')`, [lead]), /permission/)
    await asUser(t.salesB, `select public.log_outreach($1, 'comment', p_notes => 'Liked their post')`, [lead])
    await rejects(asUser(t.salesB, `select public.log_outreach($1, 'message_sent', p_new_stage => 'li_messaged')`, [lead]), /cannot change the stage/)
    await rejects(asUser(t.salesA, `insert into public.outreach_activities (lead_id, kind) values ($1, 'note')`, [lead]), /permission denied/)
    await rejects(asUser(t.salesA, `select public.log_outreach($1, 'telepathy')`, [lead]), /check constraint/)
    expect(await asUser(t.content, `select * from public.outreach_activities`)).toHaveLength(0)
  })
})

describe('linkedin_metrics', () => {
  it('counts touches separately and respects team vs own scope', async () => {
    const lead = await prospect(t.salesB, 'Metric Person', null)
    const from = new Date(Date.now() - 3_600_000).toISOString(); const to = new Date(Date.now() + 3_600_000).toISOString()
    const get = async (u: string, who: string | null) => (await asUser(u, `select public.linkedin_metrics($1, $2, $3) as m`, [from, to, who]))[0].m
    const before = await get(t.salesB, t.salesB)
    await asUser(t.salesB, `select public.log_outreach($1, 'connection_request')`, [lead])
    await asUser(t.salesB, `select public.log_outreach($1, 'message_sent')`, [lead])
    await asUser(t.salesB, `select public.log_outreach($1, 'reply_received')`, [lead])
    const after = await get(t.salesB, t.salesB)
    expect(after.requests_sent - before.requests_sent).toBe(1)
    expect(after.messages_sent - before.messages_sent).toBe(1)
    expect(after.replies - before.replies).toBe(1)
    await rejects(asUser(t.salesA, `select public.linkedin_metrics($1, $2)`, [from, to]), /own metrics/)
    const team = await get(t.founder, null)
    expect(team.by_person.length).toBeGreaterThan(0)
    expect(team.by_stage.map((s: { key: string }) => s.key)).toEqual(expect.arrayContaining(['li_found', 'li_replied', 'interested']))
    await rejects(asUser(t.content, `select public.linkedin_metrics($1, $2, $3)`, [from, to, t.content]), /do not have access/)
  })
})
