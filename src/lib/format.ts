import { APP_TZ } from './dates'

const dateFmt = new Intl.DateTimeFormat('en-IN', { timeZone: APP_TZ, day: 'numeric', month: 'short', year: 'numeric' })
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: APP_TZ, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
})
const timeFmt = new Intl.DateTimeFormat('en-IN', { timeZone: APP_TZ, hour: 'numeric', minute: '2-digit', hour12: true })
const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

export function formatDate(v: string | Date | null | undefined) {
  return v ? dateFmt.format(new Date(v)) : '—'
}
export function formatDateTime(v: string | Date | null | undefined) {
  return v ? dateTimeFmt.format(new Date(v)) : '—'
}
export function formatTime(v: string | Date | null | undefined) {
  return v ? timeFmt.format(new Date(v)) : '—'
}

export function formatRelative(v: string | Date | null | undefined, now = Date.now()) {
  if (!v) return '—'
  const diff = new Date(v).getTime() - now
  const abs = Math.abs(diff)
  const min = 60_000, hour = 60 * min, day = 24 * hour
  if (abs < min) return 'just now'
  if (abs < hour) return rtf.format(Math.round(diff / min), 'minute')
  if (abs < day) return rtf.format(Math.round(diff / hour), 'hour')
  if (abs < 30 * day) return rtf.format(Math.round(diff / day), 'day')
  return formatDate(v)
}

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
/** Money is stored as integer paise. */
export function formatPaise(paise: number | null | undefined) {
  if (paise === null || paise === undefined) return '—'
  return inr.format(paise / 100)
}
export function rupeesToPaise(rupees: string): number | null {
  const v = rupees.replace(/[,\s₹]/g, '')
  if (!v) return null
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return NaN
  const [whole, frac = ''] = v.split('.')
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'))
}

export function initials(name: string | null | undefined) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1]![0] : '')).toUpperCase() || '?'
}

export function pct(numerator: number, denominator: number) {
  if (!denominator) return '—'
  return `${Math.round((numerator / denominator) * 100)}%`
}

export function humanize(key: string) {
  return key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
}

/** "Morning" / "Afternoon" / "Evening" in the app timezone. */
export function dayPart(now = new Date()): 'Morning' | 'Afternoon' | 'Evening' {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: APP_TZ, hour: '2-digit', hourCycle: 'h23' }).format(now))
  return h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening'
}
