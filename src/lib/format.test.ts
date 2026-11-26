import { describe, expect, it } from 'vitest'
import { initials, pct, rupeesToPaise } from './format'

describe('money', () => {
  it('converts rupees to integer paise without floating point', () => {
    expect(rupeesToPaise('5,000')).toBe(500000)
    expect(rupeesToPaise('₹ 1234.5')).toBe(123450)
    expect(rupeesToPaise('0.07')).toBe(7)
    expect(rupeesToPaise('')).toBeNull()
    expect(Number.isNaN(rupeesToPaise('12.345'))).toBe(true)
  })
})

describe('misc', () => {
  it('initials and percentages', () => {
    expect(initials('Boobesh A G')).toBe('BG')
    expect(initials('')).toBe('?')
    expect(pct(1, 3)).toBe('33%')
    expect(pct(1, 0)).toBe('—')
  })
})
