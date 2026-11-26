import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { admin, asUser, createTeam, pool, rejects, roleId, signUp, uniqueEmail, type Team } from './helpers'

let t: Team

beforeAll(async () => {
  t = await createTeam()
})
afterAll(async () => {
  await pool.end()
})

describe('invitations and registration', () => {
  it('rejects sign-up without an invitation code', async () => {
    await rejects(signUp(uniqueEmail('nocode'), null), /invitation code is required/)
  })

  it('rejects an invalid code', async () => {
    await rejects(signUp(uniqueEmail('bad'), 'GT-AAAA-BBBB-CCCC-DDDD'), /Invalid invitation code/)
  })

  it('invitation codes are single-use and stored only as a hash', async () => {
    const [{ code, invitation_id }] = await asUser<{ code: string; invitation_id: string }>(
      t.founder, `select * from public.create_invitation($1)`, [await roleId('sales_intern')])
    expect(code).toMatch(/^GT-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)
    const [inv] = await admin(`select * from public.invitations where id = $1`, [invitation_id])
    expect(JSON.stringify(inv)).not.toContain(code)
    expect(inv.code_hint).toBe(code.slice(-4))

    // Codes are case/format-insensitive.
    await signUp(uniqueEmail('once'), code.toLowerCase().replace(/-/g, ' '))
    await rejects(signUp(uniqueEmail('twice'), code), /already been used/)
  })

  it('expired and revoked invitations cannot be used', async () => {
    const rid = await roleId('sales_intern')
    const [exp] = await asUser<{ code: string; invitation_id: string }>(t.founder, `select * from public.create_invitation($1)`, [rid])
    await admin(`update public.invitations set created_at = now() - interval '3 days', expires_at = now() - interval '1 minute' where id = $1`, [exp.invitation_id])
    await rejects(signUp(uniqueEmail('expired'), exp.code), /expired/)

    const [rev] = await asUser<{ code: string; invitation_id: string }>(t.founder, `select * from public.create_invitation($1)`, [rid])
    await asUser(t.founder, `select public.revoke_invitation($1)`, [rev.invitation_id])
    await rejects(signUp(uniqueEmail('revoked'), rev.code), /revoked/)

    const [check] = await asUser<{ valid: boolean; reason: string }>(null, `select * from public.check_invitation($1)`, [rev.code])
    expect(check.valid).toBe(false)
  })

  it('email-bound invitations only work for that email', async () => {
    const email = uniqueEmail('bound')
    const [inv] = await asUser<{ code: string }>(t.founder, `select * from public.create_invitation($1, $2)`, [await roleId('content_intern'), email])
    await rejects(signUp(uniqueEmail('other'), inv.code), /different email/)
    await signUp(email.toUpperCase(), inv.code)
  })

  it('anonymous users can pre-check a valid code but cannot read invitations', async () => {
    const [inv] = await asUser<{ code: string }>(t.founder, `select * from public.create_invitation($1)`, [await roleId('sales_intern')])
    const [check] = await asUser<{ valid: boolean; role_name: string }>(null, `select * from public.check_invitation($1)`, [inv.code])
    expect(check).toMatchObject({ valid: true, role_name: 'Sales intern' })
    await rejects(asUser(null, `select * from public.invitations`), /permission denied/)
  })

  it('new employees start pending; the founder activates them', async () => {
    const [p] = await admin(`select status from public.profiles where id = $1`, [t.pending])
    expect(p.status).toBe('pending_approval')
    const [s] = await admin(`select status from public.profiles where id = $1`, [t.salesA])
    expect(s.status).toBe('active')
  })
})

describe('privilege escalation is blocked', () => {
  it('only the founder role can be bootstrapped from SQL, never through the API', async () => {
    await rejects(asUser(t.salesA, `select * from public.create_founder_invitation('x@example.test')`), /permission denied/)
    await rejects(asUser(t.founder, `select * from public.create_founder_invitation('x@example.test')`), /permission denied/)
  })

  it('founder role cannot be granted by invitation', async () => {
    await rejects(asUser(t.founder, `select * from public.create_invitation($1)`, [await roleId('founder')]), /founder role cannot be granted/)
  })

  it('interns cannot invite, change roles or change statuses', async () => {
    await rejects(asUser(t.salesA, `select * from public.create_invitation($1)`, [await roleId('sales_intern')]), /permission/)
    await rejects(asUser(t.salesA, `select public.change_employee_role($1, $2)`, [t.salesA, await roleId('manager')]), /Only the founder/)
    await rejects(asUser(t.salesA, `select public.set_employee_status($1, 'active')`, [t.pending]), /permission/)
    await rejects(asUser(t.salesA, `select public.set_role_permissions($1, array['leads.assign'])`, [await roleId('sales_intern')]), /Only the founder/)
  })

  it('users cannot edit their own role or status columns', async () => {
    await rejects(asUser(t.salesA, `update public.profiles set role_id = $1 where id = $2`, [await roleId('founder'), t.salesA]), /permission denied/)
    await rejects(asUser(t.salesA, `update public.profiles set status = 'active' where id = $1`, [t.pending]), /permission denied/)
    await rejects(asUser(t.salesA, `insert into public.role_permissions (role_id, permission_key) values ($1, 'leads.assign')`, [await roleId('sales_intern')]), /permission denied/)
    // Allowed: own name/phone.
    await asUser(t.salesA, `update public.profiles set phone = '9840000000' where id = $1`, [t.salesA])
    // Not allowed: another user's name (RLS filters the row; nothing changes).
    await asUser(t.salesA, `update public.profiles set full_name = 'Hacked' where id = $1`, [t.salesB])
    const [b] = await admin(`select full_name from public.profiles where id = $1`, [t.salesB])
    expect(b.full_name).toBe('Sales B')
  })

  it('the founder cannot be deactivated through the API', async () => {
    await rejects(asUser(t.founder, `select public.set_employee_status($1, 'exited')`, [t.founder]), /founder account status/)
  })
})

describe('pending and deactivated accounts', () => {
  it('a pending user sees only their own profile and no business data', async () => {
    const profiles = await asUser(t.pending, `select id from public.profiles`)
    expect(profiles.map((r) => r.id)).toEqual([t.pending])
    expect(await asUser(t.pending, `select * from public.leads`)).toHaveLength(0)
    expect(await asUser(t.pending, `select * from public.my_permissions()`)).toHaveLength(0)
  })

  it('deactivating an employee removes access immediately', async () => {
    const rid = await roleId('sales_intern')
    const [inv] = await asUser<{ code: string }>(t.founder, `select * from public.create_invitation($1)`, [rid])
    const u = await signUp(uniqueEmail('leaver'), inv.code)
    await asUser(t.founder, `select public.set_employee_status($1, 'active')`, [u])
    expect((await asUser(u, `select * from public.my_permissions()`)).length).toBeGreaterThan(0)
    await asUser(t.founder, `select public.set_employee_status($1, 'exited', 'Internship ended')`, [u])
    expect(await asUser(u, `select * from public.my_permissions()`)).toHaveLength(0)
    expect((await asUser(u, `select id from public.profiles`)).map((r) => r.id)).toEqual([u])
  })
})

describe('private employee data', () => {
  it('stipends and private notes are founder-only by default', async () => {
    await asUser(t.founder, `select public.add_stipend_change($1, 500000, 'monthly', '2026-12-01')`, [t.salesA])
    await asUser(t.founder, `select public.add_stipend_change($1, 600000, 'monthly', '2027-01-01', 'Raise')`, [t.salesA])
    const hist = await asUser(t.founder, `select amount_paise from public.stipend_history where profile_id = $1 order by effective_from`, [t.salesA])
    expect(hist.map((r) => Number(r.amount_paise))).toEqual([500000, 600000])

    expect(await asUser(t.salesA, `select * from public.stipend_history`)).toHaveLength(0)
    expect(await asUser(t.manager, `select * from public.stipend_history`)).toHaveLength(0)
    expect(await asUser(t.salesB, `select * from public.employee_details`)).toHaveLength(0)
    await rejects(asUser(t.salesA, `select public.add_stipend_change($1, 1, 'monthly', '2027-02-01')`, [t.salesA]), /permission/)
  })

  it('audit log is visible to the founder only and records key actions', async () => {
    const rows = await asUser(t.founder, `select action from public.audit_logs`)
    const actions = new Set(rows.map((r) => r.action))
    expect(actions.has('invitation.created')).toBe(true)
    expect(actions.has('employee.status_changed')).toBe(true)
    expect(actions.has('stipend.changed')).toBe(true)
    expect(await asUser(t.salesA, `select * from public.audit_logs`)).toHaveLength(0)
    await rejects(asUser(t.founder, `delete from public.audit_logs`), /permission denied/)
  })
})
