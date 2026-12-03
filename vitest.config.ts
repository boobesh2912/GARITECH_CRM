import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias: [
          { find: /^npm:@supabase\/supabase-js@.*$/, replacement: new URL('./tests/unit/stubs/supabase-js.ts', import.meta.url).pathname },
          { find: /^npm:web-push@.*$/, replacement: new URL('./tests/unit/stubs/web-push.ts', import.meta.url).pathname },
        ] },
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts', 'tests/unit/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'db',
          include: ['tests/db/**/*.test.ts'],
          environment: 'node',
          testTimeout: 30000,
          fileParallelism: false,
        },
      },
    ],
  },
})
