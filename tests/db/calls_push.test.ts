import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { admin, asUser, createTeam, pool, rejects, type Team } from './helpers'

let t: Team
const lead = async (name: string, stage = 'ready_to_call') =>
  (await admin<{ id: string }>(`insert into public.leads (business_name, stage_key, created_by) values ($1, $2, $3) returning id`, [name, stage, t.founder]))[0].id

beforeAll(async () => { t = await createTeam() })
afterAll(async () => { await pool.end() })

describe('log_calls_batch', () => {
  it('logs several calls for yourself, advances early stages only forward, is idempotent', async () => {
    const a = await lead('Batch A'); const b = await lead('Batch B'); const c = await lead('Batch C', 'interested')
    const ref = randomUUID()
    const calls = [
      { lead_id: a, outcome_key: 'connected', client_ref: ref },
      { lead_id: b, outcome_key: 'not_answered' },
      { lead_id: c, outcome_key: 'not_answered' },
    ]
    const [r] = await asUser(t.salesA, `select public.log_calls_batch(null, $1::jsonb) as r`, [JSON.stringify(calls)])
    expect(r.r).toMatchObject({ inserted: 3, skipped: 0 })
    const stages = await admin(`select business_name, stage_key from public.leads where id = any($1) order by business_name`, [[a, b, c]])
    expect(stages.map((s) => s.stage_key)).toEqual(['connected', 'attempted_contact', 'interested'])
    const [r2] = await asUser(t.salesA, `select public.log_calls_batch(null, $1::jsonb) as r`, [JSON.stringify([calls[0]])])
    expect(r2.r).toMatchObject({ inserted: 0, skipped: 1 })
  })

  it('on-behalf logging needs calls.log_for_others and an eligible target', async () => {
    const l = await lead('Behalf A')
    const payload = JSON.stringify([{ lead_id: l, outcome_key: 'connected', called_at: new Date(Date.now() - 86400000).toISOString() }])
    await rejects(asUser(t.salesB, `select public.log_calls_batch($1, $2::jsonb)`, [t.salesA, payload]), /only log your own/)
    await rejects(asUser(t.cofounder, `select public.log_calls_batch($1, $2::jsonb)`, [t.content, payload]), /not allowed to log calls/)
    await asUser(t.cofounder, `select public.log_calls_batch($1, $2::jsonb)`, [t.salesA, payload])
    const rows = await admin(`select caller_id from public.call_activities where lead_id = $1`, [l])
    expect(rows[0].caller_id).toBe(t.salesA)
    expect((await asUser(t.salesA, `select kind from public.notifications where kind = 'calls.added_for_you'`)).length).toBeGreaterThan(0)
    expect((await admin(`select 1 from public.audit_logs where action = 'call.logged_for'`)).length).toBeGreaterThan(0)
  })

  it('validates input', async () => {
    const l = await lead('Validate A')
    await rejects(asUser(t.salesA, `select public.log_calls_batch(null, '[]'::jsonb)`), /at least one/)
    await rejects(asUser(t.salesA, `select public.log_calls_batch(null, $1::jsonb)`, [JSON.stringify([{ lead_id: l, outcome_key: 'nope' }])]), /Unknown call outcome/)
    await rejects(asUser(t.salesA, `select public.log_calls_batch(null, $1::jsonb)`, [JSON.stringify([{ lead_id: l, outcome_key: 'connected', called_at: new Date(Date.now() + 3600e3).toISOString() }])]), /future/)
    await rejects(asUser(t.salesA, `select public.log_calls_batch(null, $1::jsonb)`, [JSON.stringify(Array.from({ length: 51 }, () => ({ lead_id: l, outcome_key: 'connected' })))]), /up to 50/)
    await rejects(asUser(t.pending, `select public.log_calls_batch(null, $1::jsonb)`, [JSON.stringify([{ lead_id: l, outcome_key: 'connected' }])]), /not active/)
  })
})

describe('push notifications', () => {
  const key = 'B'.repeat(87)
  const sub = { e: 'https://push.example.test/abc', k: 'k'.repeat(87), a: 'a'.repeat(22) }

  it('subscriptions are per person; config is hidden and founder-only', async () => {
    await asUser(t.salesA, `select public.save_push_subscription($1,$2,$3,'test')`, [sub.e, sub.k, sub.a])
    expect(await asUser(t.salesA, `select endpoint from public.push_subscriptions`)).toHaveLength(1)
    expect(await asUser(t.salesB, `select endpoint from public.push_subscriptions`)).toHaveLength(0)
    await rejects(asUser(t.salesA, `insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth) values ($1,'https://x.test/1',$2,$3)`, [t.salesA, sub.k, sub.a]), /permission denied/)
    await rejects(asUser(t.salesA, `select * from public.push_config`), /permission denied/)
    await rejects(asUser(t.cofounder, `select public.set_push_config($1,'https://x.supabase.co/functions/v1/send-push','anon','https://x.vercel.app')`, [key]), /Only the founder/)
    await asUser(t.salesB, `select public.delete_push_subscription($1)`, [sub.e])
    expect(await asUser(t.salesA, `select endpoint from public.push_subscriptions`)).toHaveLength(1)
    expect((await asUser(t.salesA, `select public.get_push_public_key() as k`))[0].k).toBeNull()
  })

  it('setup, status, and the trigger posts new notifications to the function', async () => {
    await admin(`create schema if not exists net`)
    await admin(`create table if not exists public._net_log (url text, body jsonb, headers jsonb)`)
    await admin(`create or replace function net.http_post(url text, body jsonb, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 1000) returns bigint language plpgsql as $$ begin insert into public._net_log values (url, body, headers); return 1; end $$`)
    await admin(`truncate public._net_log`)
    await asUser(t.founder, `select public.set_push_config($1,'https://x.supabase.co/functions/v1/send-push','anon-key','https://x.vercel.app')`, [key])
    expect((await asUser(t.salesA, `select public.get_push_public_key() as k`))[0].k).toBe(key)
    // set_push_config clears old devices
    expect(await admin(`select 1 from public.push_subscriptions`)).toHaveLength(0)
    await asUser(t.salesA, `select public.save_push_subscription($1,$2,$3,'test')`, [sub.e, sub.k, sub.a])
    const st = (await asUser(t.founder, `select public.push_status() as s`))[0].s
    expect(st).toMatchObject({ configured: true, enabled: true, people: 1, devices: 1, net_available: true })
    await rejects(asUser(t.salesA, `select public.push_status()`), /Leadership only/)

    await asUser(t.salesA, `select public.send_test_notification()`)
    await asUser(t.salesB, `select public.send_test_notification()`)   // no subscription → no post
    const log = await admin(`select * from public._net_log`)
    expect(log).toHaveLength(1)
    expect(log[0].url).toBe('https://x.supabase.co/functions/v1/send-push')
    expect(log[0].body).toMatchObject({ recipient_id: t.salesA, kind: 'test' })
    expect(log[0].headers['x-webhook-secret']).toMatch(/^[0-9a-f]{48}$/)

    // a failing http layer never blocks the notification
    await admin(`create or replace function net.http_post(url text, body jsonb, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 1000) returns bigint language plpgsql as $$ begin raise exception 'boom'; end $$`)
    await asUser(t.salesA, `select public.send_test_notification()`)
    expect((await asUser(t.salesA, `select 1 from public.notifications where kind = 'test'`)).length).toBe(2)

    await asUser(t.founder, `select public.disable_push()`)
    expect((await asUser(t.salesA, `select public.get_push_public_key() as k`))[0].k).toBeNull()
    await admin(`drop schema net cascade; drop table public._net_log`)
  })
})
