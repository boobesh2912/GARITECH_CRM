/**
 * Database test helpers. Tests run against a local PostgreSQL started by
 * `npm run db:local`, which applies tests/db/supabase-shim.sql and every
 * migration. Queries "as a user" run inside a transaction with the
 * `authenticated` role and a JWT `sub` claim — the same way PostgREST
 * executes requests on Supabase, so RLS and grants are exercised for real.
 */
import pg from 'pg'

export const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://postgres@127.0.0.1:54329/garitech_test'

export const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 4 })

export async function admin<T extends pg.QueryResultRow = pg.QueryResultRow>(sql: string, params: unknown[] = []) {
  const res = await pool.query<T>(sql, params)
  return res.rows
}

export async function asUser<T extends pg.QueryResultRow = pg.QueryResultRow>(
  userId: string | null,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const client = await pool.connect()
  try {
    await client.query('begin')
    if (userId) {
      await client.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: userId, role: 'authenticated' }),
      ])
      await client.query('set local role authenticated')
    } else {
      await client.query('set local role anon')
    }
    const res = await client.query<T>(sql, params)
    await client.query('commit')
    return res.rows
  } catch (err) {
    await client.query('rollback')
    throw err
  } finally {
    client.release()
  }
}

/** Expect a promise to reject with a message matching `pattern`. */
export async function rejects(p: Promise<unknown>, pattern: RegExp) {
  try {
    await p
  } catch (err) {
    const msg = (err as Error).message
    if (!pattern.test(msg)) throw new Error(`Expected error matching ${pattern}, got: ${msg}`)
    return
  }
  throw new Error(`Expected rejection matching ${pattern}, but it succeeded`)
}

/** Simulates Supabase Auth creating a user (fires the on_auth_user_created trigger). */
export async function signUp(email: string, invitationCode: string | null, fullName = email.split('@')[0]) {
  const meta: Record<string, string> = { full_name: fullName }
  if (invitationCode) meta.invitation_code = invitationCode
  const rows = await admin<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [email, JSON.stringify(meta)],
  )
  return rows[0].id
}

export async function roleId(key: string) {
  const rows = await admin<{ id: string }>(`select id from public.roles where key = $1`, [key])
  return rows[0].id
}

let counter = 0
export function uniqueEmail(prefix: string) {
  counter += 1
  return `${prefix}.${Date.now()}.${counter}@example.test`
}

export interface Team {
  founder: string
  manager: string
  salesA: string
  salesB: string
  content: string
  pending: string
  cofounder: string
}

/** Creates a founder (via SQL-editor bootstrap) and invited, activated staff. */
export async function createTeam(): Promise<Team> {
  // Each test file gets a fresh founder: deactivate any previous founder first.
  await admin(`update public.profiles set status = 'exited' where role_id = (select id from public.roles where is_founder)`)
  const [{ code: founderCode }] = await admin<{ code: string }>(
    `select code from public.create_founder_invitation($1)`,
    [uniqueEmail('founder')],
  )
  const founderEmail = (await admin<{ email: string }>(
    `select email from public.invitations where code_hash = public.hash_invitation_code($1)`,
    [founderCode],
  ))[0].email
  const founder = await signUp(founderEmail, founderCode, 'Founder Test')

  async function invite(roleKey: string, name: string, activate = true) {
    const rid = await roleId(roleKey)
    const [{ code }] = await asUser<{ code: string }>(founder, `select code from public.create_invitation($1)`, [rid])
    const id = await signUp(uniqueEmail(roleKey), code, name)
    if (activate) await asUser(founder, `select public.set_employee_status($1, 'active')`, [id])
    return id
  }

  return {
    founder,
    manager: await invite('manager', 'Manager Test'),
    salesA: await invite('sales_intern', 'Sales A'),
    salesB: await invite('sales_intern', 'Sales B'),
    content: await invite('content_intern', 'Content Test'),
    pending: await invite('sales_intern', 'Pending Intern', false),
    cofounder: await invite('cofounder', 'Co Founder'),
  }
}
