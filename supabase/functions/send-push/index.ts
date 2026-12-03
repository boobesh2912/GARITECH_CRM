// Supabase Edge Function: send-push
// Called by the database (pg_net trigger on `notifications`) with a shared secret header.
// Sends a Web Push message to every device the recipient has subscribed, and forgets dead devices.
// Secrets needed (Supabase → Edge Functions → Secrets): VAPID_PRIVATE_KEY. Supabase fills SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY in automatically. Deploy with "Verify JWT" OFF (the shared secret protects it).

export interface PushPayload { notification_id: string; recipient_id: string; title: string; body?: string | null; link?: string | null; kind?: string }

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Only same-site relative links are allowed in a notification. */
export function safeLink(link: string | null | undefined): string {
  return link && /^\/[A-Za-z0-9/_\-?=&#.%]*$/.test(link) && !link.startsWith('//') ? link : '/notifications'
}

export function buildMessage(p: PushPayload): string {
  return JSON.stringify({
    title: String(p.title ?? 'Gari Tech HQ').slice(0, 120),
    body: String(p.body ?? '').slice(0, 240),
    url: safeLink(p.link),
    tag: p.kind ?? 'general',
    id: p.notification_id,
  })
}

/** 404 / 410 mean the device unsubscribed or the app was removed. */
export const isGone = (status: number | undefined) => status === 404 || status === 410

export async function handle(req: Request, deps: {
  secret: string
  loadSubscriptions: (profileId: string) => Promise<{ endpoint: string; p256dh: string; auth: string }[]>
  send: (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, message: string) => Promise<void>
  remove: (endpoint: string) => Promise<void>
}): Promise<Response> {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  if (!deps.secret || !safeEqual(req.headers.get('x-webhook-secret') ?? '', deps.secret)) return new Response('Forbidden', { status: 403 })
  let p: PushPayload
  try { p = (await req.json()) as PushPayload } catch { return new Response('Bad request', { status: 400 }) }
  if (!p?.recipient_id || !p.title) return new Response('Bad request', { status: 400 })
  const subs = await deps.loadSubscriptions(p.recipient_id)
  const message = buildMessage(p)
  let sent = 0, removed = 0
  await Promise.all(subs.map(async (s) => {
    try { await deps.send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, message); sent++ }
    catch (e) {
      if (isGone((e as { statusCode?: number }).statusCode)) { await deps.remove(s.endpoint); removed++ }
    }
  }))
  return Response.json({ sent, removed })
}

// ---- Deno entry point (not executed in unit tests) ----
const g = globalThis as unknown as { Deno?: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): void } }
if (g.Deno) {
  const Deno = g.Deno
  const dyn = (spec: string) => import(/* @vite-ignore */ spec)
  Deno.serve(async (req) => {
    const { createClient } = await dyn('npm:@supabase/supabase-js@2')
    const webpush = (await dyn('npm:web-push@3.6.7')).default
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    const { data: cfg } = await db.from('push_config').select('public_key, webhook_secret, site_url, enabled').eq('id', true).maybeSingle()
    const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
    if (!cfg?.enabled || !cfg.public_key || !privateKey) return new Response('Not configured', { status: 503 })
    webpush.setVapidDetails(cfg.site_url ?? 'https://example.com', cfg.public_key, privateKey)
    return handle(req, {
      secret: cfg.webhook_secret ?? '',
      loadSubscriptions: async (id) => (await db.from('push_subscriptions').select('endpoint, p256dh, auth').eq('profile_id', id)).data ?? [],
      send: async (sub, message) => { await webpush.sendNotification(sub, message, { TTL: 3600, urgency: 'high' }) },
      remove: async (endpoint) => { await db.from('push_subscriptions').delete().eq('endpoint', endpoint) },
    })
  })
}
