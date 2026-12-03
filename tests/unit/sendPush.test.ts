import { describe, expect, it, vi } from 'vitest'
import { buildMessage, handle, safeEqual, safeLink } from '../../supabase/functions/send-push/index'

const req = (secret: string, body: unknown, method = 'POST') =>
  new Request('https://x.test/functions/v1/send-push', { method, headers: { 'x-webhook-secret': secret }, body: method === 'POST' ? JSON.stringify(body) : undefined })
const payload = { notification_id: 'n1', recipient_id: 'u1', title: 'New task', body: 'Do it', link: '/tasks/1', kind: 'task.assigned' }

describe('send-push', () => {
  it('compares secrets and sanitises links', () => {
    expect(safeEqual('abc', 'abc')).toBe(true)
    expect(safeEqual('abc', 'abd')).toBe(false)
    expect(safeLink('/tasks/12?x=1')).toBe('/tasks/12?x=1')
    expect(safeLink('//evil.com')).toBe('/notifications')
    expect(safeLink('https://evil.com')).toBe('/notifications')
    expect(safeLink(null)).toBe('/notifications')
    expect(JSON.parse(buildMessage(payload))).toMatchObject({ title: 'New task', url: '/tasks/1' })
  })

  it('rejects wrong secret, wrong method, bad body', async () => {
    const deps = { secret: 's', loadSubscriptions: vi.fn(async () => []), send: vi.fn(), remove: vi.fn() }
    expect((await handle(req('nope', payload), deps)).status).toBe(403)
    expect((await handle(req('s', payload, 'GET'), deps)).status).toBe(405)
    expect((await handle(req('s', { title: 'x' }), deps)).status).toBe(400)
    expect(deps.loadSubscriptions).not.toHaveBeenCalled()
  })

  it('sends to each device and removes gone ones', async () => {
    const subs = [{ endpoint: 'https://a', p256dh: 'k', auth: 'a' }, { endpoint: 'https://b', p256dh: 'k', auth: 'a' }, { endpoint: 'https://c', p256dh: 'k', auth: 'a' }]
    const send = vi.fn(async (s: { endpoint: string }) => { if (s.endpoint === 'https://b') throw Object.assign(new Error('gone'), { statusCode: 410 }); if (s.endpoint === 'https://c') throw Object.assign(new Error('oops'), { statusCode: 500 }) })
    const remove = vi.fn(async () => undefined)
    const res = await handle(req('s', payload), { secret: 's', loadSubscriptions: async () => subs, send, remove })
    expect(await res.json()).toEqual({ sent: 1, removed: 1 })
    expect(remove).toHaveBeenCalledWith('https://b')
  })
})
