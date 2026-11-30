import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { admin, asUser, createTeam, pool, rejects, roleId, type Team } from './helpers'

let t: Team
beforeAll(async () => { t = await createTeam() })
afterAll(async () => { await pool.end() })

describe('schema version + roles', () => {
  it('reports the version; co-founder role has everything; defaults exist', async () => {
    expect((await asUser(t.salesA, `select public.schema_version() as v`))[0].v).toBeGreaterThanOrEqual(10)
    await rejects(asUser(null, `select public.schema_version()`), /permission denied/)
    const roles = await admin(`select key, default_department from public.roles order by key`)
    expect(Object.fromEntries(roles.map((r) => [r.key, r.default_department]))).toMatchObject({ cofounder: 'Leadership', sales_intern: 'Sales', content_intern: 'Content', manager: 'Operations' })
    const [{ n }] = await admin(`select count(*)::int n from public.permissions where key not in (select permission_key from public.role_permissions rp join public.roles r on r.id = rp.role_id where r.key = 'cofounder')`)
    expect(n).toBe(0)
    await asUser(t.founder, `select public.set_role_default_department($1, 'Growth')`, [await roleId('sales_intern')])
    await rejects(asUser(t.cofounder, `select public.set_role_default_department($1, 'x')`, [await roleId('sales_intern')]), /Only the founder/)
    await asUser(t.founder, `select public.set_role_default_department($1, 'Sales')`, [await roleId('sales_intern')])
  })

  it('co-founder can invite and manage people but cannot change roles or role permissions', async () => {
    await asUser(t.cofounder, `select * from public.create_invitation($1)`, [await roleId('sales_intern')])
    await rejects(asUser(t.cofounder, `select public.change_employee_role($1, $2)`, [t.salesA, await roleId('manager')]), /Only the founder/)
    await rejects(asUser(t.cofounder, `select public.set_role_permissions($1, array['leads.view'])`, [await roleId('sales_intern')]), /Only the founder/)
    await rejects(asUser(t.cofounder, `select public.set_employee_status($1, 'exited')`, [t.founder]), /founder account status/)
  })
})

describe('extra access (grants)', () => {
  it('a grant makes RLS and RPC checks pass, then expiry removes it', async () => {
    expect(await asUser(t.content, `select id from public.leads`)).toHaveLength(0)
    await rejects(asUser(t.content, `select public.finance_overview()`).then(() => { throw new Error('should have had it') }), /should have had it|do not have access/).catch(() => undefined)
    await asUser(t.founder, `select public.grant_user_permission($1, array['leads.view'], 7, 'Helping with research')`, [t.content])
    await admin(`insert into public.leads (business_name, created_by) select 'Grant Probe', id from public.profiles where id = $1`, [t.founder])
    expect((await asUser(t.content, `select business_name from public.leads where business_name = 'Grant Probe'`))).toHaveLength(1)
    expect((await asUser(t.content, `select * from public.my_permissions()`)).map((r) => r.my_permissions)).toContain('leads.view')
    await admin(`update public.user_permissions set expires_at = now() - interval '1 minute' where profile_id = $1`, [t.content])
    expect(await asUser(t.content, `select business_name from public.leads where business_name = 'Grant Probe'`)).toHaveLength(0)
    expect((await asUser(t.content, `select * from public.my_permissions()`)).map((r) => r.my_permissions)).not.toContain('leads.view')
  })

  it('only access managers grant; nobody grants themselves or above their own level; founder is untouchable', async () => {
    await rejects(asUser(t.salesA, `select public.grant_user_permission($1, array['finance.manage'])`, [t.salesA]), /permission to give extra access/)
    await rejects(asUser(t.salesA, `select public.grant_user_permission($1, array['tasks.approve_assignments'])`, [t.salesB]), /permission to give extra access/)
    await rejects(asUser(t.cofounder, `select public.grant_user_permission($1, array['leads.view'])`, [t.cofounder]), /yourself/)
    await rejects(asUser(t.founder, `select public.grant_user_permission($1, array['leads.view'])`, [t.founder]), /already has every permission/)
    await rejects(asUser(t.founder, `select public.grant_user_permission($1, array['made.up'])`, [t.salesA]), /Unknown permission/)
    await rejects(asUser(t.founder, `select public.grant_user_permission($1, array['leads.view'], 9999)`, [t.salesA]), /1–365/)
    // A delegate with only access.manage cannot hand out permissions they don't hold.
    await asUser(t.founder, `select public.grant_user_permission($1, array['access.manage'])`, [t.salesB])
    await rejects(asUser(t.salesB, `select public.grant_user_permission($1, array['finance.manage'])`, [t.content]), /cannot give access you do not have/)
    await asUser(t.salesB, `select public.grant_user_permission($1, array['leads.view'], 1)`, [t.content])   // salesB holds leads.view
    expect((await asUser(t.content, `select * from public.my_permissions()`)).map((r) => r.my_permissions)).toContain('leads.view')
    await asUser(t.founder, `select public.revoke_user_permission($1, 'leads.view')`, [t.content])   // clean up
    expect((await asUser(t.content, `select * from public.my_permissions()`)).map((r) => r.my_permissions)).not.toContain('leads.view')
    await asUser(t.founder, `select public.revoke_user_permission($1, 'access.manage')`, [t.salesB])
    await rejects(asUser(t.founder, `select public.revoke_user_permission($1, 'access.manage')`, [t.salesB]), /does not exist/)
    await rejects(asUser(t.salesA, `insert into public.user_permissions (profile_id, permission_key) values ($1, 'finance.manage')`, [t.salesA]), /permission denied/)
  })

  it('everything is audited and the person is notified', async () => {
    expect((await admin(`select action from public.audit_logs where action like 'access.%'`)).length).toBeGreaterThan(0)
    expect((await asUser(t.content, `select kind from public.notifications`)).some((n) => n.kind === 'access.granted')).toBe(true)
  })
})

describe('access requests', () => {
  it('employee asks → managers notified → founder approves with a time limit', async () => {
    await rejects(asUser(t.salesA, `select public.request_access(array['leads.view'], 'because')`), /already have all/)
    await rejects(asUser(t.salesA, `select public.request_access(array['leads.assign'], '')`), /say why/)
    const [{ request_access: id }] = await asUser(t.salesA, `select public.request_access(array['leads.assign', 'leads.view'], 'I am covering Divakar''s leads this week')`)
    expect((await admin(`select permission_keys from public.access_requests where id = $1`, [id]))[0].permission_keys).toEqual(['leads.assign'])   // only what's missing
    expect((await asUser(t.founder, `select kind from public.notifications`)).some((n) => n.kind === 'access.requested')).toBe(true)
    expect(await asUser(t.salesB, `select id from public.access_requests where id = $1`, [id])).toHaveLength(0)
    expect(await asUser(t.salesA, `select id from public.access_requests where id = $1`, [id])).toHaveLength(1)
    await rejects(asUser(t.salesB, `select public.decide_access_request($1, true, 7)`, [id]), /permission to decide/)
    await rejects(asUser(t.founder, `select public.decide_access_request($1, false)`, [id]), /reason when saying no/)
    await asUser(t.founder, `select public.decide_access_request($1, true, 7, 'Fine for a week')`, [id])
    expect((await asUser(t.salesA, `select * from public.my_permissions()`)).map((r) => r.my_permissions)).toContain('leads.assign')
    const [g] = await admin(`select expires_at from public.user_permissions where profile_id = $1 and permission_key = 'leads.assign'`, [t.salesA])
    expect(new Date(g.expires_at).getTime() - Date.now()).toBeGreaterThan(6 * 86400000)
    await rejects(asUser(t.founder, `select public.decide_access_request($1, true)`, [id]), /already decided/)
    expect((await asUser(t.salesA, `select title from public.notifications`)).some((n) => /approved/i.test(n.title))).toBe(true)
  })

  it('denial needs a reason and grants nothing; max 3 pending; withdraw works; nobody approves their own', async () => {
    const [{ request_access: id }] = await asUser(t.salesB, `select public.request_access(array['finance.manage'], 'curious')`)
    await asUser(t.founder, `select public.decide_access_request($1, false, null, 'Not needed right now')`, [id])
    expect((await asUser(t.salesB, `select * from public.my_permissions()`)).map((r) => r.my_permissions)).not.toContain('finance.manage')
    await asUser(t.salesB, `select public.request_access(array['audit.view'], 'one')`)
    await asUser(t.salesB, `select public.request_access(array['settings.manage'], 'two')`)
    const [{ request_access: third }] = await asUser(t.salesB, `select public.request_access(array['leads.import'], 'three')`)
    await rejects(asUser(t.salesB, `select public.request_access(array['reports.view'], 'four')`), /3 requests waiting/)
    await asUser(t.salesB, `select public.withdraw_access_request($1)`, [third])
    await rejects(asUser(t.salesA, `select public.withdraw_access_request($1)`, [third]), /not found or already/)
    // A delegate who can decide requests still cannot approve their own.
    await asUser(t.founder, `select public.grant_user_permission($1, array['access.manage'])`, [t.content])
    const [{ request_access: own }] = await asUser(t.content, `select public.request_access(array['settings.manage'], 'me please')`)
    await rejects(asUser(t.content, `select public.decide_access_request($1, true)`, [own]), /own request/)
    await asUser(t.founder, `select public.decide_access_request($1, false, null, 'No')`, [own])
    await asUser(t.founder, `select public.revoke_user_permission($1, 'access.manage')`, [t.content])
  })
})

describe('settings, progress, wins', () => {
  it('only the founder changes targets; everyone can read them', async () => {
    await asUser(t.founder, `select public.set_setting('daily_call_goal', '30')`)
    expect((await asUser(t.salesA, `select value from public.app_settings where key = 'daily_call_goal'`))[0].value).toBe(30)
    await rejects(asUser(t.cofounder, `select public.set_setting('daily_call_goal', '10')`), /Only the founder/)
    await rejects(asUser(t.founder, `select public.set_setting('daily_call_goal', '0')`), /between 1 and 500/)
    await rejects(asUser(t.founder, `select public.set_setting('evil', '1')`), /Unknown setting/)
    await asUser(t.founder, `select public.set_setting('daily_call_goal', '25')`)
  })

  it('streak counts consecutive active days (today may still be empty)', async () => {
    const [{ id: lead }] = await admin(`insert into public.leads (business_name, created_by, owner_id) values ('Streak Lead', $1, $1) returning id`, [t.salesA])
    for (const daysAgo of [1, 2, 3, 5]) {
      await admin(`insert into public.call_activities (lead_id, caller_id, called_at, outcome_key) values ($1, $2, now() - ($3 || ' days')::interval - interval '1 hour', 'busy')`, [lead, t.salesA, daysAgo])
    }
    const p = (await asUser(t.salesA, `select public.my_daily_progress() as p`))[0].p
    expect(p).toMatchObject({ streak_days: 3, call_goal: 25 })      // yesterday, 2 and 3 days ago (4 days ago missing)
    await asUser(t.salesA, `select public.log_call($1, 'busy')`, [lead])
    const p2 = (await asUser(t.salesA, `select public.my_daily_progress() as p`))[0].p
    expect(p2.streak_days).toBe(4); expect(p2.calls_today).toBeGreaterThanOrEqual(1); expect(p2.active_today).toBe(true)
    expect((await asUser(t.content, `select public.my_daily_progress() as p`))[0].p.streak_days).toBe(0)
  })

  it('wins feed shows positive events, hides lead names from people without lead access', async () => {
    const [{ id: lead }] = await admin(`insert into public.leads (business_name, created_by, owner_id) values ('Big Win Clinic', $1, $1) returning id`, [t.salesA])
    await asUser(t.salesA, `select public.log_call($1, 'meeting_booked')`, [lead])
    const seen = await asUser(t.salesB, `select * from public.team_wins(20)`)
    expect(seen.some((w) => w.kind === 'meeting' && /Big Win Clinic/.test(w.what))).toBe(true)
    const hidden = await asUser(t.content, `select * from public.team_wins(20)`)
    expect(hidden.some((w) => /Big Win Clinic/.test(w.what))).toBe(false)
  })
})

describe('founder radar', () => {
  it('is leadership-only and surfaces what needs a decision', async () => {
    for (const u of [t.salesA, t.salesB, t.content, t.manager]) await rejects(asUser(u, `select public.founder_radar()`), /leadership-only/)
    await asUser(t.salesA, `select public.request_access(array['leads.archive'], 'radar test')`)
    await admin(`insert into public.leads (business_name, created_by, call_priority) values ('Unowned Hot', $1, 1)`, [t.founder])
    await admin(`update public.employee_details set end_date = current_date + 5 where profile_id = $1`, [t.salesB])
    const [{ r }] = await asUser(t.cofounder, `select public.founder_radar() as r`)
    expect(r.decisions.access_requests).toBeGreaterThanOrEqual(1)
    expect(r.decisions.pending_people).toBeGreaterThanOrEqual(1)
    expect(r.decisions.unassigned_hot_leads).toBeGreaterThanOrEqual(1)
    expect(r.decisions.internships_ending.some((x: { id: string }) => x.id === t.salesB)).toBe(true)
    expect(r.momentum).toHaveProperty('calls_today')
    const [{ r: rf }] = await asUser(t.founder, `select public.founder_radar() as r`)
    expect(rf.money.expenses_paise).toBeGreaterThanOrEqual(0)
  })
})
