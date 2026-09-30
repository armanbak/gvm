import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config'

/**
 * Worker integration tests run inside workerd with a real local D1, so they
 * exercise migrations, sessions and per-user isolation end to end.
 */
export default defineWorkersConfig({
  test: {
    name: 'worker',
    include: ['apps/worker/tests/**/*.test.ts'],
    passWithNoTests: true,
    poolOptions: {
      workers: {
        wrangler: { configPath: './vitest.wrangler.toml' },
        miniflare: { compatibilityFlags: ['nodejs_compat'] },
      },
    },
  },
})
