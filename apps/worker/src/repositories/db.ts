import { drizzle } from 'drizzle-orm/d1'
import type { BatchItem } from 'drizzle-orm/batch'
import type { WorkerEnv } from '../types'
import * as schema from './schema'

/** One Drizzle database handle per request; repositories are the only consumers. */
export function getDb(env: WorkerEnv) {
  return drizzle(env.DB, { schema })
}

export type Db = ReturnType<typeof getDb>

/** Anything `db.batch` can execute; a batch runs as one D1 transaction. */
export type BatchStatement = BatchItem<'sqlite'>

/**
 * `db.batch` is typed as a non-empty tuple, but statements are assembled from
 * conditionals at runtime. The emptiness check happens here, once, instead of at
 * every call site.
 */
export function runBatch(db: Db, statements: readonly BatchStatement[]): Promise<unknown[]> {
  if (!statements.length) return Promise.resolve([])
  return db.batch(statements as [BatchStatement, ...BatchStatement[]])
}
