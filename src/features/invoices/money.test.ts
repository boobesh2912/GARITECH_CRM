import { describe, expect, it } from 'vitest'
import { docDate, inr, invoiceState, invoiceTotals, lineAmount, type LineInput } from './money'

const std = (rupees: number, qty = 1): LineInput => ({ qty, unit_price_paise: Math.round(rupees * 100), base_paise: null, percent: null })

describe('totals match the real Gari Tech invoices', () => {
  it('KMC: 3000 + 200 = ₹3,200', () => expect(invoiceTotals('standard', [std(3000), std(200)], 0, false).total).toBe(320000))
  it('Essential (2 yr): 3866.40 + 4499 + 1199 = ₹9,564.40; 1 yr: ₹8,198', () => {
    expect(invoiceTotals('standard', [std(3866.4), std(4499), std(1199)], 0, false).total).toBe(956440)
    expect(invoiceTotals('standard', [std(2500), std(4499), std(1199)], 0, false).total).toBe(819800)
  })
  it('Kamatchi: 3101 + 5499 = ₹8,600', () => expect(invoiceTotals('standard', [std(3101), std(5499)], 0, false).total).toBe(860000))
  it('Commission: ₹5,698 × 20% = ₹1,139.60, ₹1,140 when rounded', () => {
    const line: LineInput = { qty: 1, unit_price_paise: 0, base_paise: 569800, percent: 20 }
    expect(invoiceTotals('commission', [line], 0, false).total).toBe(113960)
    expect(invoiceTotals('commission', [line], 0, true).total).toBe(114000)
  })
})

describe('edge cases', () => {
  it('quantities, fractional percentages and discounts', () => {
    expect(lineAmount('standard', std(333, 1.5))).toBe(49950)
    expect(lineAmount('commission', { qty: 1, unit_price_paise: 0, base_paise: 100000, percent: 12.5 })).toBe(12500)
    expect(invoiceTotals('standard', [std(100)], 25000, false).total).toBe(0)
    expect(invoiceTotals('standard', [std(1000)], 25000, false)).toEqual({ subtotal: 100000, total: 75000 })
  })
})

describe('formatting and state', () => {
  it('shows decimals only when needed', () => {
    expect(inr(320000)).toBe('₹3,200'); expect(inr(956440)).toBe('₹9,564.40'); expect(inr(113960)).toBe('₹1,139.60'); expect(inr(null)).toBe('—')
  })
  it('template date style', () => expect(docDate('2025-11-06')).toBe('November 06, 2025'))
  it('payment state', () => {
    const base = { status: 'sent' as const, total_paise: 1000, paid_paise: 0, due_date: '2026-11-20' }
    expect(invoiceState(base, '2026-11-10')).toBe('sent')
    expect(invoiceState({ ...base, paid_paise: 400 }, '2026-11-10')).toBe('partial')
    expect(invoiceState(base, '2026-11-21')).toBe('overdue')
    expect(invoiceState({ ...base, paid_paise: 1000 }, '2026-12-01')).toBe('paid')
    expect(invoiceState({ ...base, status: 'draft' }, '2026-12-01')).toBe('draft')
    expect(invoiceState({ ...base, status: 'void' }, '2026-12-01')).toBe('void')
  })
})
