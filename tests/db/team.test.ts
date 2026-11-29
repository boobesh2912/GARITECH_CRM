import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { admin, asUser, createTeam, pool, rejects, roleId, signUp, uniqueEmail, type Team } from './helpers'

let t: Team
beforeAll(async () => { t = await createTeam() })
afterAll(async () => { await pool.end() })

describe('invitations: dates, designation, departments', () => {
  it('carries start/end dates into the private employee record; designation defaults to the role name', async () => {
    const [inv] = await asUser<{ code: string }>(t.founder,
      `select * from public.create_invitation($1, null, 72, null, 'Sales', null, '2026-12-01', '2027-03-01', 'internship')`, [await roleId('sales_intern')])
    const id = await signUp(uniqueEmail('dates'), inv.code)
    const [p] = await admin(`select designation, department from public.profiles where id = $1`, [id])
    expect(p).toMatchObject({ designation: 'Sales intern', department: 'Sales' })
    const [d] = await admin(`select joining_date::text, end_date::text, engagement_type from public.employee_details where profile_id = $1`, [id])
    expect(d).toEqual({ joining_date: '2026-12-01', end_date: '2027-03-01', engagement_type: 'internship' })
  })

  it('rejects an end date before the start date', async () => {
    await rejects(asUser(t.founder, `select * from public.create_invitation($1, null, 72, null, null, null, '2026-12-10', '2026-12-01')`, [await roleId('sales_intern')]), /End date must be after/)
  })

  it('founder can add departments (idempotent, case-insensitive); interns cannot', async () => {
    const [a] = await asUser(t.founder, `select public.add_department('Video Editing') as id`)
    const [b] = await asUser(t.founder, `select public.add_department('video editing') as id`)
    expect(b.id).toBe(a.id)
    await rejects(asUser(t.salesA, `select public.add_department('Hackers')`), /permission/)
    await rejects(asUser(t.founder, `select public.add_department('x')`), /2–60/)
  })

  it('engagement can be extended by the founder only, and is audited', async () => {
    await asUser(t.founder, `select public.extend_engagement($1, '2027-06-01', 'Doing great')`, [t.salesA])
    const [d] = await admin(`select end_date::text from public.employee_details where profile_id = $1`, [t.salesA])
    expect(d.end_date).toBe('2027-06-01')
    expect(await admin(`select 1 from public.audit_logs where action = 'employee.engagement_extended' and entity_id = $1`, [t.salesA])).toHaveLength(1)
    await rejects(asUser(t.salesA, `select public.extend_engagement($1, '2030-01-01')`, [t.salesA]), /permission/)
  })
})

describe('money board', () => {
  it('everyone active can read the overview; only the founder writes', async () => {
    await asUser(t.founder, `select public.add_finance_entry('investment', 1000000, '2026-11-29', 'Tools', 'seed')`)
    await asUser(t.founder, `select public.add_finance_entry('return', 300000, '2026-11-29')`)
    const [e] = await asUser(t.founder, `select public.add_finance_entry('expense', 1500000, '2026-11-29', 'Software') as id`)
    for (const u of [t.salesA, t.content, t.manager, t.founder]) {
      const [{ finance_overview: o }] = await asUser(u, `select public.finance_overview()`)
      expect(o.invested_paise).toBeGreaterThanOrEqual(1000000)
    }
    const [{ finance_overview: o }] = await asUser(t.salesA, `select public.finance_overview()`)
    expect(Number(o.balance_paise)).toBe(Number(o.invested_paise) + Number(o.returns_paise) - Number(o.expenses_paise))
    expect(o.return_on_investment_pct).toBeCloseTo(30, 1)
    await rejects(asUser(t.salesA, `select public.add_finance_entry('expense', 100, '2026-11-29')`), /permission/)
    await rejects(asUser(t.manager, `select public.archive_finance_entry($1)`, [e.id]), /permission/)
    await rejects(asUser(t.salesA, `insert into public.finance_entries (kind, amount_paise, entry_date) values ('expense', 1, now())`), /permission denied/)
    await rejects(asUser(t.founder, `delete from public.finance_entries`), /permission denied/)
  })

  it('archived entries drop out of totals; removing finance.view hides the board', async () => {
    const before = (await asUser(t.founder, `select public.finance_overview() as o`))[0].o
    const [e] = await asUser(t.founder, `select public.add_finance_entry('expense', 50000, '2026-11-29', 'Oops') as id`)
    await asUser(t.founder, `select public.archive_finance_entry($1, 'duplicate')`, [e.id])
    const after = (await asUser(t.founder, `select public.finance_overview() as o`))[0].o
    expect(after.expenses_paise).toBe(before.expenses_paise)

    const internRole = await roleId('content_intern')
    const perms = (await admin(`select permission_key from public.role_permissions where role_id = $1`, [internRole])).map((r) => r.permission_key)
    await asUser(t.founder, `select public.set_role_permissions($1, $2)`, [internRole, perms.filter((p) => p !== 'finance.view')])
    await rejects(asUser(t.content, `select public.finance_overview()`), /do not have access/)
    expect(await asUser(t.content, `select * from public.finance_entries`)).toHaveLength(0)
    await asUser(t.founder, `select public.set_role_permissions($1, $2)`, [internRole, perms])
  })
})

describe('team board', () => {
  it('managers post; targeted posts are visible only to the audience; notifications go out', async () => {
    await rejects(asUser(t.salesA, `select public.post_announcement('meeting', 'x', null, 'https://meet.example/x')`), /permission/)
    await asUser(t.manager, `select public.post_announcement('meeting', 'Daily standup', 'Join!', 'https://meet.google.com/abc-defg-hij', now() + interval '1 hour')`)
    const [priv] = await asUser(t.founder, `select public.post_announcement('link', 'Only for A', null, 'https://example.test/doc', null, $1) as id`, [[t.salesA]])
    expect((await asUser(t.salesA, `select title from public.announcements`)).map((r) => r.title)).toEqual(expect.arrayContaining(['Daily standup', 'Only for A']))
    expect((await asUser(t.salesB, `select title from public.announcements`)).map((r) => r.title)).not.toContain('Only for A')
    expect((await asUser(t.salesA, `select kind from public.notifications`)).some((n) => n.kind === 'announcement.meeting')).toBe(true)
    await rejects(asUser(t.founder, `select public.post_announcement('link', 'bad', null, 'javascript:alert(1)')`), /violates check constraint/)
    await rejects(asUser(t.salesA, `select public.archive_announcement($1)`, [priv.id]), /Only the author/)
    await asUser(t.founder, `select public.archive_announcement($1)`, [priv.id])
    expect((await asUser(t.salesA, `select title from public.announcements`)).map((r) => r.title)).not.toContain('Only for A')
  })
})

describe('check-in / check-out', () => {
  it('stays checked in until checkout, is idempotent, and one open session per person', async () => {
    const [a] = await asUser(t.salesA, `select public.check_in() as id`)
    const [b] = await asUser(t.salesA, `select public.check_in() as id`)
    expect(b.id).toBe(a.id)
    // "closing the tab" = a brand new connection: still open.
    const open = await asUser(t.salesA, `select id from public.attendance_sessions where checked_out_at is null`)
    expect(open).toHaveLength(1)
    await asUser(t.salesA, `select public.check_out('Finished 20 calls')`)
    await rejects(asUser(t.salesA, `select public.check_out()`), /not checked in/)
    const [s] = await admin(`select work_note, checked_out_at from public.attendance_sessions where id = $1`, [a.id])
    expect(s.work_note).toBe('Finished 20 calls')
  })

  it('privacy: interns see only their own sessions; team summary needs permission', async () => {
    await asUser(t.salesB, `select public.check_in()`)
    expect((await asUser(t.salesA, `select profile_id from public.attendance_sessions`)).every((r) => r.profile_id === t.salesA)).toBe(true)
    const from = new Date(Date.now() - 86400000).toISOString(); const to = new Date(Date.now() + 3600000).toISOString()
    await rejects(asUser(t.salesA, `select * from public.attendance_summary($1, $2)`, [from, to]), /permission/)
    const rows = await asUser(t.manager, `select * from public.attendance_summary($1, $2)`, [from, to])
    expect(rows.find((r) => r.profile_id === t.salesB)).toMatchObject({ checked_in_now: true })
    expect(rows.find((r) => r.profile_id === t.salesA)!.checked_in_now).toBeFalsy()
    await rejects(asUser(t.salesA, `insert into public.attendance_sessions (profile_id) values ($1)`, [t.salesA]), /permission denied/)
    await rejects(asUser(t.pending, `select public.check_in()`), /not active/)
  })

  it('founder can close a forgotten session; interns cannot', async () => {
    const [{ id }] = await admin(`select id from public.attendance_sessions where profile_id = $1 and checked_out_at is null`, [t.salesB])
    await admin(`update public.attendance_sessions set checked_in_at = now() - interval '20 hours' where id = $1`, [id])
    const from = new Date(Date.now() - 86400000).toISOString(); const to = new Date(Date.now() + 3600000).toISOString()
    const rows = await asUser(t.founder, `select * from public.attendance_summary($1, $2)`, [from, to])
    expect(rows.find((r) => r.profile_id === t.salesB)!.looks_forgotten).toBe(true)
    await rejects(asUser(t.salesA, `select public.force_check_out($1)`, [id]), /permission/)
    await asUser(t.founder, `select public.force_check_out($1, now() - interval '12 hours', 'Forgot')`, [id])
    expect(await admin(`select 1 from public.attendance_sessions where id = $1 and checked_out_at is not null`, [id])).toHaveLength(1)
  })
})
