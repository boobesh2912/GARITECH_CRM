import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EXPECTED_SCHEMA_VERSION } from '../../src/lib/schema'

describe('schema version', () => {
  it('matches the number of migration files (so the app can warn when the database is behind)', () => {
    const files = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql'))
    expect(files.length).toBe(EXPECTED_SCHEMA_VERSION)
  })
})
