import { env } from './env'

/** All timestamps are stored in UTC; boundaries are computed in the app timezone (Asia/Kolkata by default). */
export const APP_TZ = env.timezone

interface Ymd { y: number; m: number; d: number }

function partsInTz(date: Date, tz: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
  const out: Record<string, number> = {}
  for (const p of f.formatToParts(date)) if (p.type !== 'literal') out[p.type] = Number(p.value)
  return { y: out.year!, m: out.month!, d: out.day!, h: out.hour!, min: out.minute!, s: out.second! }
}

/** Offset (ms) of tz from UTC at the given instant. */
function tzOffset(date: Date, tz: string) {
  const p = partsInTz(date, tz)
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(date.getTime() / 1000) * 1000
}

/** UTC instant for a wall-clock time in tz. */
export function zonedTimeToUtc(ymd: Ymd, hours = 0, minutes = 0, tz = APP_TZ): Date {
  const guess = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d, hours, minutes))
  const offset = tzOffset(guess, tz)
  const result = new Date(guess.getTime() - offset)
  // Re-check across DST transitions (not relevant for IST, kept for correctness).
  const offset2 = tzOffset(result, tz)
  return offset2 === offset ? result : new Date(guess.getTime() - offset2)
}

export function todayYmd(tz = APP_TZ, now = new Date()): Ymd {
  const p = partsInTz(now, tz)
  return { y: p.y, m: p.m, d: p.d }
}

export function addDays(ymd: Ymd, days: number): Ymd {
  const t = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d + days))
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }
}

export function ymdToString(ymd: Ymd) {
  return `${ymd.y}-${String(ymd.m).padStart(2, '0')}-${String(ymd.d).padStart(2, '0')}`
}

export function parseYmd(s: string): Ymd | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return null
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) }
}

export type RangeKey = 'today' | 'week' | 'month' | 'last7' | 'last30' | 'custom'

export interface DateRange { key: RangeKey; from: Date; to: Date; label: string }

/** Inclusive-start / exclusive-end ranges in the app timezone. Weeks start Monday. */
export function computeRange(key: RangeKey, custom?: { from: string; to: string }, now = new Date(), tz = APP_TZ): DateRange {
  const today = todayYmd(tz, now)
  const start = (ymd: Ymd) => zonedTimeToUtc(ymd, 0, 0, tz)
  switch (key) {
    case 'today':
      return { key, from: start(today), to: start(addDays(today, 1)), label: 'Today' }
    case 'week': {
      const dow = (new Date(Date.UTC(today.y, today.m - 1, today.d)).getUTCDay() + 6) % 7
      const monday = addDays(today, -dow)
      return { key, from: start(monday), to: start(addDays(today, 1)), label: 'This week' }
    }
    case 'month':
      return { key, from: start({ ...today, d: 1 }), to: start(addDays(today, 1)), label: 'This month' }
    case 'last7':
      return { key, from: start(addDays(today, -6)), to: start(addDays(today, 1)), label: 'Last 7 days' }
    case 'last30':
      return { key, from: start(addDays(today, -29)), to: start(addDays(today, 1)), label: 'Last 30 days' }
    case 'custom': {
      const f = (custom && parseYmd(custom.from)) || today
      const t = (custom && parseYmd(custom.to)) || today
      return { key, from: start(f), to: start(addDays(t, 1)), label: `${ymdToString(f)} → ${ymdToString(t)}` }
    }
  }
}

/** Value for <input type="datetime-local"> showing an instant in the app timezone. */
export function toDateTimeLocal(value: string | Date | null | undefined, tz = APP_TZ): string {
  if (!value) return ''
  const p = partsInTz(new Date(value), tz)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.h)}:${pad(p.min)}`
}

/** Parses <input type="datetime-local"> as app-timezone wall-clock time → ISO (UTC). */
export function fromDateTimeLocal(value: string, tz = APP_TZ): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value)
  if (!m) return null
  return zonedTimeToUtc({ y: +m[1]!, m: +m[2]!, d: +m[3]! }, +m[4]!, +m[5]!, tz).toISOString()
}

/** Default follow-up time: tomorrow 11:00 in app tz. */
export function defaultFollowUpLocal(tz = APP_TZ) {
  return `${ymdToString(addDays(todayYmd(tz), 1))}T11:00`
}

/** True when the instant is before now. Kept out of components so render stays pure. */
export function isPast(value: string | Date | null | undefined, now = Date.now()): boolean {
  return value ? new Date(value).getTime() < now : false
}
