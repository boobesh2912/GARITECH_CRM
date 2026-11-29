import { describe, expect, it } from 'vitest'
import { QUOTES, quoteOfTheDay } from './quotes'

describe('quoteOfTheDay', () => {
  it('is stable within a day and rotates across days', () => {
    const a = new Date('2026-11-29T01:00:00Z'), b = new Date('2026-11-29T20:00:00Z'), c = new Date('2026-11-30T05:00:00Z')
    expect(quoteOfTheDay(a)).toBe(quoteOfTheDay(b))
    expect(quoteOfTheDay(c)).not.toBe(quoteOfTheDay(a))
    expect(QUOTES.length).toBeGreaterThan(10)
  })
})
