import { drizzle } from 'drizzle-orm/d1'
import type { WorkerEnv } from '../types'
import * as schema from './schema'

/** One Drizzle database handle per request; repositories are the only consumers. */
export function getDb(env: WorkerEnv) {
  return drizzle(env.DB, { schema })
}

export type Db = ReturnType<typeof getDb>
