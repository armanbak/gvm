import type { D1Migration } from '@cloudflare/vitest-pool-workers/config'

/** Bindings exposed to the test runtime by vitest.worker.config.ts. */
declare module 'cloudflare:test' {
  interface ProvidedEnv {
    DB: D1Database
    MIGRATIONS: D1Migration[]
  }
}
