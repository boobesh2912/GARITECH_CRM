/** Pure helpers for the CSV importer (kept separate so they can be unit-tested). */

export function parsePriority(v: string | undefined): 1 | 2 | 3 | null {
  const t = (v ?? '').trim()
  if (/hot|^p?1\b/i.test(t)) return 1
  if (/warm|^p?2\b/i.test(t)) return 2
  if (/normal|^p?3\b/i.test(t)) return 3
  return null
}

export function matchStage(value: string | undefined, stages: Array<{ key: string; label: string }>): string | null {
  const t = (value ?? '').trim().toLowerCase()
  if (!t) return null
  const slug = t.replace(/[^a-z]+/g, '_')
  return stages.find((s) => s.key === slug || s.label.toLowerCase() === t)?.key ?? null
}

export function placeIdFromMaps(url: string | undefined): string | null {
  return url?.match(/place_id:([\w-]+)/)?.[1] ?? null
}

export function parseRating(v: string | undefined): number | null {
  if (!v?.trim()) return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 && n <= 5 ? Math.round(n * 10) / 10 : null
}

export function parseCount(v: string | undefined, max = Number.MAX_SAFE_INTEGER): number | null {
  if (!v?.trim()) return null
  const n = Number(v)
  return Number.isInteger(n) && n >= 0 && n <= max ? n : null
}

export const FIELDS = [
  { key: 'business_name', label: 'Business / person name', required: true, guess: ['business', 'name', 'clinic', 'company', 'business name'] },
  { key: 'contact_person', label: 'Contact person', guess: ['contact', 'contact person', 'doctor', 'owner'] },
  { key: 'phone', label: 'Phone', guess: ['phone', 'mobile', 'number', 'contact number', 'phone number'] },
  { key: 'alt_phone', label: 'Alternate phone', guess: ['alt phone', 'alternate', 'phone 2', 'landline'] },
  { key: 'email', label: 'Email', guess: ['email', 'mail', 'e-mail'] },
  { key: 'website', label: 'Website', guess: ['website', 'site', 'url', 'web'] },
  { key: 'instagram_url', label: 'Instagram', guess: ['instagram', 'insta'] },
  { key: 'linkedin_url', label: 'LinkedIn profile link', guess: ['linkedin', 'linkedin url', 'profile url', 'profile'] },
  { key: 'headline', label: 'Headline / what they do', guess: ['headline', 'what they do', 'title', 'role'] },
  { key: 'company', label: 'Company', guess: ['company', 'organisation', 'organization'] },
  { key: 'stage', label: 'Stage (if your file has one)', guess: ['stage'] },
  { key: 'priority', label: 'Priority (Hot / Warm / Normal or P1–P3)', guess: ['priority'] },
  { key: 'call_order', label: 'Call order', guess: ['call order', 'order'] },
  { key: 'rating', label: 'Google rating', guess: ['rating'] },
  { key: 'review_count', label: 'Google reviews', guess: ['reviews', 'review count'] },
  { key: 'maps_url', label: 'Google Maps link', guess: ['google maps', 'maps', 'map link'] },
  { key: 'external_id', label: 'ID from your sheet', guess: ['sheet id', 'lead id', 'id'] },
  { key: 'address', label: 'Address', guess: ['address', 'location'] },
  { key: 'city', label: 'City', guess: ['city', 'town'] },
  { key: 'service_area', label: 'Service area', guess: ['area', 'locality', 'service area'] },
  { key: 'industry', label: 'Industry (matched to list)', guess: ['industry', 'category', 'type', 'speciality', 'specialty'] },
  { key: 'source', label: 'Source (matched to list)', guess: ['source', 'lead source', 'channel'] },
  { key: 'requirement', label: 'Requirement', guess: ['requirement', 'need', 'problem'] },
  { key: 'notes', label: 'Notes', guess: ['notes', 'note', 'remarks', 'comments', 'status'] },
] as const
export type FieldKey = (typeof FIELDS)[number]['key']


export function guessMapping(headers: string[]): Record<FieldKey, number | -1> {
  const lower = headers.map((h) => h.trim().toLowerCase())
  const used = new Set<number>()
  const out = {} as Record<FieldKey, number | -1>
  for (const f of FIELDS) {
    let idx = lower.findIndex((h, i) => !used.has(i) && (f.guess as readonly string[]).includes(h))
    // A "Google Maps URL" column must never be taken for the Website column.
    if (idx === -1) idx = lower.findIndex((h, i) => !used.has(i) && !(f.key === 'website' && /map/.test(h)) && f.guess.some((g) => h.includes(g)))
    if (idx !== -1) used.add(idx)
    out[f.key] = idx
  }
  return out
}

