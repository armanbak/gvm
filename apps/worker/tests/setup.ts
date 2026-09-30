import { applyD1Migrations, env } from 'cloudflare:test'
import { beforeAll } from 'vitest'

/** Applies the SQL migrations once per test file, before any test runs. */
beforeAll(async () => {
  await applyD1Migrations(env.DB, env.MIGRATIONS)
})
