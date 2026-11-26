import { describe, expect, it } from 'vitest'
import { ensureUrl, normalizeDomain, normalizePhone, telHref } from './normalize'

describe('normalizePhone', () => {
  it.each([
    ['+91 98400 12345', '9840012345'],
    ['098400-12345', '9840012345'],
    ['919840012345', '9840012345'],
    ['9840012345', '9840012345'],
    ['044 2499 1234', '4424991234'],
    ['', null],
    ['12', null],
  ])('%s → %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected)
  })
})

describe('normalizeDomain', () => {
  it('strips protocol, www, path and port', () => {
    expect(normalizeDomain('https://www.Example.in/about?x=1')).toBe('example.in')
    expect(normalizeDomain('example.in:8080')).toBe('example.in')
    expect(normalizeDomain('  ')).toBeNull()
  })
})

describe('links', () => {
  it('builds tel and https links', () => {
    expect(telHref('98400 12345')).toBe('tel:+919840012345')
    expect(ensureUrl('example.in')).toBe('https://example.in')
    expect(ensureUrl('http://x.in')).toBe('http://x.in')
  })
})
