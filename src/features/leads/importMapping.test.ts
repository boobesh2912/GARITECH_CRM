import { describe, expect, it } from 'vitest'
import { matchStage, parseCount, parsePriority, parseRating, placeIdFromMaps } from './importMapping'

const stages = [{ key: 'ready_to_call', label: 'Ready to Call' }, { key: 'li_request_sent', label: 'Request sent' }, { key: 'nurture', label: 'Nurture / Follow Later' }]

describe('import mapping', () => {
  it('priority from words or P-codes', () => {
    expect(['Hot', 'P1 - HOT (no website)', '1', 'warm', 'P2 - Warm', 'Normal', 'P3 - Normal', '', 'x'].map(parsePriority)).toEqual([1, 1, 1, 2, 2, 3, 3, null, null])
  })
  it('stage by key or label, case-insensitive', () => {
    expect(matchStage('Ready to Call', stages)).toBe('ready_to_call')
    expect(matchStage('request SENT', stages)).toBe('li_request_sent')
    expect(matchStage('Nurture / Follow Later', stages)).toBe('nurture')
    expect(matchStage('Totally unknown', stages)).toBeNull()
  })
  it('numbers are validated', () => {
    expect(parseRating('4.6')).toBe(4.6); expect(parseRating('7')).toBeNull(); expect(parseRating('')).toBeNull()
    expect(parseCount('12')).toBe(12); expect(parseCount('1.5')).toBeNull(); expect(parseCount('100', 99)).toBeNull()
  })
  it('place id from a Maps link', () => {
    expect(placeIdFromMaps('https://www.google.com/maps/place/?q=place_id:ChIJRTCph8xnUjoRj9OSZLSLrnY')).toBe('ChIJRTCph8xnUjoRj9OSZLSLrnY')
    expect(placeIdFromMaps('https://example.test')).toBeNull()
  })
})

import { FIELDS, guessMapping } from './importMapping'

describe('automatic column matching', () => {
  const names = (headers: string[]) => {
    const m = guessMapping(headers)
    return Object.fromEntries(FIELDS.map((f) => [f.key, m[f.key] === -1 ? null : headers[m[f.key]!]]))
  }
  it('matches the cleaned calling-leads CSV', () => {
    const h = ['Business', 'Contact person', 'Phone', 'Website', 'Instagram', 'City', 'Area', 'Industry', 'Source', 'Priority', 'Call order', 'Rating', 'Reviews', 'Google Maps', 'Notes', 'Sheet ID']
    expect(names(h)).toMatchObject({ business_name: 'Business', contact_person: 'Contact person', phone: 'Phone', website: 'Website', instagram_url: 'Instagram', city: 'City', service_area: 'Area',
      industry: 'Industry', source: 'Source', priority: 'Priority', call_order: 'Call order', rating: 'Rating', review_count: 'Reviews', maps_url: 'Google Maps', notes: 'Notes', external_id: 'Sheet ID' })
  })
  it('matches the cleaned LinkedIn CSV', () => {
    const h = ['Name', 'Headline', 'Source', 'Stage', 'Priority', 'Notes']
    expect(names(h)).toMatchObject({ business_name: 'Name', headline: 'Headline', source: 'Source', stage: 'Stage', priority: 'Priority', notes: 'Notes' })
  })
})

describe('website guess', () => {
  it('never takes a Google Maps URL column as the website', () => {
    const m = guessMapping(['Business', 'Phone', 'Google Maps URL', 'Website'])
    expect(m.website).toBe(3)
    const m2 = guessMapping(['Business', 'Phone', 'Google Maps URL'])
    expect(m2.website).toBe(-1)
  })
})
