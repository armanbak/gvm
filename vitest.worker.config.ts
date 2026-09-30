import { defineWorkersConfig, readD1Migrations } from '@cloudflare/vitest-pool-workers/config'

/**
 * Worker integration tests run inside workerd with a real local D1. Migrations
 * are read here (Node side) and handed to the test runtime, where
 * `tests/setup.ts` applies them before the first test.
 */
const migrations = await readD1Migrations('./migrations')

export default defineWorkersConfig({
  test: {
    name: 'worker',
    include: ['apps/worker/tests/**/*.test.ts'],
    setupFiles: ['./apps/worker/tests/setup.ts'],
    passWithNoTests: true,
    poolOptions: {
      workers: {
        wrangler: { configPath: './vitest.wrangler.toml' },
        miniflare: {
          compatibilityFlags: ['nodejs_compat'],
          // A developer's `.dev.vars` must never reach the test runtime: two
          // tests assert on the "no key configured" message, and a real key
          // would send them to the network instead.
          bindings: { MIGRATIONS: migrations, GEMINI_API_KEYS: '' },
        },
      },
    },
  },
})
