import { and, eq, lt } from 'drizzle-orm'
import { ulid, nowIso } from '../lib/ids'
import * as t from './schema'
import type { Db } from './db'

/** Sessions live for 180 days; the cookie Max-Age matches this value. */
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 180

/** Stores only the hash of the opaque token that lives in the cookie. */
export async function createSession(db: Db, userId: string, tokenHash: string): Promise<void> {
  const now = nowIso()
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString()
  await db.insert(t.sessions).values({
    id: ulid(),
    userId,
    tokenHash,
    expiresAt,
    createdAt: now,
    updatedAt: now,
  })
}

/** Returns the user behind a token hash, or null when the session is gone/expired. */
export async function findUserIdByToken(db: Db, tokenHash: string): Promise<string | null> {
  const rows = await db
    .select({ userId: t.sessions.userId, expiresAt: t.sessions.expiresAt })
    .from(t.sessions)
    .where(eq(t.sessions.tokenHash, tokenHash))
    .limit(1)
  const row = rows[0]
  if (!row) return null
  if (row.expiresAt <= nowIso()) {
    await deleteSession(db, tokenHash)
    return null
  }
  return row.userId
}

export async function deleteSession(db: Db, tokenHash: string): Promise<void> {
  await db.delete(t.sessions).where(eq(t.sessions.tokenHash, tokenHash))
}

/** Housekeeping: drop sessions that are past their expiry. */
export async function purgeExpiredSessions(db: Db): Promise<void> {
  await db.delete(t.sessions).where(lt(t.sessions.expiresAt, nowIso()))
}

export async function countSessions(db: Db, userId: string): Promise<number> {
  const rows = await db
    .select({ n: t.sessions.id })
    .from(t.sessions)
    .where(and(eq(t.sessions.userId, userId)))
  return rows.length
}
