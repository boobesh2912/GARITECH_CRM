import { describe, expect, it } from 'vitest'
import { computeRange, fromDateTimeLocal, toDateTimeLocal, zonedTimeToUtc } from './dates'

const TZ = 'Asia/Kolkata'

describe('timezone helpers', () => {
  it('converts IST wall-clock to UTC', () => {
    expect(zonedTimeToUtc({ y: 2026, m: 12, d: 1 }, 0, 0, TZ).toISOString()).toBe('2026-11-30T18:30:00.000Z')
    expect(fromDateTimeLocal('2026-12-01T11:00', TZ)).toBe('2026-12-01T05:30:00.000Z')
    expect(toDateTimeLocal('2026-12-01T05:30:00.000Z', TZ)).toBe('2026-12-01T11:00')
  })

  it('computes IST day/week/month ranges', () => {
    // 2026-11-26 01:00 IST == 2026-11-25T19:30Z (a Thursday)
    const now = new Date('2026-11-25T19:30:00Z')
    const today = computeRange('today', undefined, now, TZ)
    expect(today.from.toISOString()).toBe('2026-11-25T18:30:00.000Z')
    expect(today.to.toISOString()).toBe('2026-11-26T18:30:00.000Z')
    const week = computeRange('week', undefined, now, TZ)
    expect(week.from.toISOString()).toBe('2026-11-22T18:30:00.000Z') // Monday 23 Nov IST
    const month = computeRange('month', undefined, now, TZ)
    expect(month.from.toISOString()).toBe('2026-10-31T18:30:00.000Z')
    const custom = computeRange('custom', { from: '2026-11-01', to: '2026-11-02' }, now, TZ)
    expect(custom.to.toISOString()).toBe('2026-11-02T18:30:00.000Z')
  })
})
