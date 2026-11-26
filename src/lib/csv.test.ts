import { describe, expect, it } from 'vitest'
import { csvCell, parseCsv, toCsv } from './csv'

describe('parseCsv', () => {
  it('handles quotes, commas, newlines and BOM', () => {
    const rows = parseCsv('\uFEFFname,phone\r\n"Dr. A, Clinic","98400"\n"Say ""hi""",\n\n"multi\nline",1')
    expect(rows).toEqual([['name', 'phone'], ['Dr. A, Clinic', '98400'], ['Say "hi"', ''], ['multi\nline', '1']])
  })
})

describe('csv export', () => {
  it('escapes and blocks formula injection', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('+91 98400')).toBe(`'+91 98400`)
    expect(csvCell(null)).toBe('')
    expect(toCsv(['a', 'b'], [[1, 'x,y']])).toBe('a,b\r\n1,"x,y"')
  })
})
