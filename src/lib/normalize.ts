/** Mirrors public.normalize_phone in the database. */
export function normalizePhone(input: string | null | undefined): string | null {
  let d = (input ?? '').replace(/\D/g, '')
  if (!d) return null
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  else if (d.length === 13 && d.startsWith('091')) d = d.slice(3)
  return d.length < 6 ? null : d
}

/** Mirrors public.normalize_domain. */
export function normalizeDomain(input: string | null | undefined): string | null {
  const v = (input ?? '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/[/?#:].*$/, '')
  return v || null
}

/** Adds https:// to bare domains so links work. */
export function ensureUrl(input: string | null | undefined): string | null {
  const v = (input ?? '').trim()
  if (!v) return null
  return /^https?:\/\//i.test(v) ? v : `https://${v}`
}

export function telHref(phone: string | null | undefined): string | null {
  const n = normalizePhone(phone)
  if (!n) return null
  return n.length === 10 ? `tel:+91${n}` : `tel:${n}`
}

export function whatsappHref(phone: string | null | undefined): string | null {
  const n = normalizePhone(phone)
  if (!n) return null
  return `https://wa.me/${n.length === 10 ? `91${n}` : n}`
}
