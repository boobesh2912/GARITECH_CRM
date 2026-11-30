/** Invoice maths in integer paise. Mirrors public._recalc_invoice in the database (the server is the source of truth). */
export type Layout = 'standard' | 'commission'

export interface LineInput { qty: number; unit_price_paise: number; base_paise: number | null; percent: number | null }

export function lineAmount(layout: Layout, l: LineInput): number {
  if (layout === 'commission') return Math.round(((l.base_paise ?? 0) * Math.round((l.percent ?? 0) * 1000)) / 100_000)
  return Math.round((Math.round(l.qty * 100) * l.unit_price_paise) / 100)
}

export function invoiceTotals(layout: Layout, lines: LineInput[], discountPaise: number, roundTotal: boolean) {
  const subtotal = lines.reduce((s, l) => s + lineAmount(layout, l), 0)
  let total = Math.max(subtotal - discountPaise, 0)
  if (roundTotal) total = Math.round(total / 100) * 100
  return { subtotal, total }
}

/** ₹3,200 · ₹9,564.40 — decimals only when needed. */
export function inr(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return '—'
  const whole = paise % 100 === 0
  return '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })
}

export type InvoiceState = 'draft' | 'void' | 'paid' | 'partial' | 'overdue' | 'sent'

export function invoiceState(inv: { status: 'draft' | 'sent' | 'void'; total_paise: number; paid_paise: number; due_date: string | null }, todayIso: string): InvoiceState {
  if (inv.status === 'void') return 'void'
  if (inv.status === 'draft') return 'draft'
  if (inv.total_paise > 0 && inv.paid_paise >= inv.total_paise) return 'paid'
  if (inv.due_date && inv.due_date < todayIso) return 'overdue'
  return inv.paid_paise > 0 ? 'partial' : 'sent'
}

/** 2026-11-06 → "November 06, 2025" style used on the template (no timezone shifts). */
export function docDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString('en-US', { month: 'long', day: '2-digit', year: 'numeric', timeZone: 'UTC' })
}
