import { describe, expect, it } from 'vitest'
import { cleanSupabaseUrl } from './env'

describe('cleanSupabaseUrl', () => {
  it('strips trailing slashes, API paths, quotes and spaces', () => {
    for (const raw of ['https://abc.supabase.co/', 'https://abc.supabase.co/rest/v1/', ' "https://abc.supabase.co" ', 'abc.supabase.co'])
      expect(cleanSupabaseUrl(raw)).toBe('https://abc.supabase.co')
    expect(cleanSupabaseUrl('')).toBe('')
  })
})
