import { describe, expect, it } from 'vitest'
import { generateVapidKeys, urlBase64ToUint8Array } from '../../src/features/push/vapid'

describe('vapid keys', () => {
  it('generates a 65-byte public key (87 chars) and a 32-byte private key (43 chars)', async () => {
    const k = await generateVapidKeys()
    expect(k.publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/)
    expect(k.privateKey).toMatch(/^[A-Za-z0-9_-]{43}$/)
    const raw = urlBase64ToUint8Array(k.publicKey)
    expect(raw.length).toBe(65)
    expect(raw[0]).toBe(4)
  })
})
