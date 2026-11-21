import { eq, inArray, sql } from 'drizzle-orm'
import { DEFAULT_SETTINGS, normalizeSettings, settingsSchema, type Settings } from '@wortschatz/shared'
import { ulid, nowIso } from '../lib/ids'
import { getDb, runBatch, type Db } from './db'
import * as t from './schema'
import type { WorkerEnv } from '../types'

export interface UserRecord {
  id: string
  name: string
  settings: Settings
  createdAt: string
  updatedAt: string
}

function toRecord(row: typeof t.users.$inferSelect): UserRecord {
  let settings: Settings = DEFAULT_SETTINGS
  try {
    const parsed = settingsSchema.safeParse(JSON.parse(row.settingsJson))
    if (parsed.success) settings = normalizeSettings(parsed.data)
  } catch {
    /* corrupt settings fall back to defaults rather than breaking the app */
  }
  return {
    id: row.id,
    name: row.name,
    settings,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function dbFor(env: WorkerEnv): Db {
  return getDb(env)
}

/** Name-only users: no passwords, the session cookie is the only credential. */
export async function createUser(db: Db, name: string): Promise<UserRecord> {
  const now = nowIso()
  const id = ulid()
  await db.insert(t.users).values({
    id,
    name,
    settingsJson: JSON.stringify(DEFAULT_SETTINGS),
    createdAt: now,
    updatedAt: now,
  })
  return { id, name, settings: DEFAULT_SETTINGS, createdAt: now, updatedAt: now }
}

export async function listUsers(db: Db): Promise<UserRecord[]> {
  const rows = await db.select().from(t.users).orderBy(t.users.name)
  return rows.map(toRecord)
}

export async function getUserById(db: Db, id: string): Promise<UserRecord | null> {
  const rows = await db.select().from(t.users).where(eq(t.users.id, id)).limit(1)
  const row = rows[0]
  return row ? toRecord(row) : null
}

export async function getUserByName(db: Db, name: string): Promise<UserRecord | null> {
  const rows = await db.select().from(t.users).where(eq(t.users.name, name)).limit(1)
  const row = rows[0]
  return row ? toRecord(row) : null
}

export async function updateSettings(
  db: Db,
  id: string,
  settings: Settings,
): Promise<UserRecord | null> {
  const now = nowIso()
  await db
    .update(t.users)
    .set({ settingsJson: JSON.stringify(settings), updatedAt: now })
    .where(eq(t.users.id, id))
  return getUserById(db, id)
}

/**
 * Removes every row owned by the user in one batch. Explicit statements are used
 * instead of relying on `ON DELETE CASCADE` so the intent is visible and testable.
 */
export async function deleteUser(db: Db, id: string): Promise<void> {
  const owned = await db.select({ id: t.words.id }).from(t.words).where(eq(t.words.userId, id))
  const wordIds = owned.map((row) => row.id)
  await runBatch(db, [
    db
      .delete(t.wordsFts)
      .where(inArray(t.wordsFts.wordId, wordIds.length ? wordIds : ['__none__'])),
    db.delete(t.examples).where(eq(t.examples.userId, id)),
    db.delete(t.meanings).where(eq(t.meanings.userId, id)),
    db.delete(t.sectionWords).where(eq(t.sectionWords.userId, id)),
    db.delete(t.words).where(eq(t.words.userId, id)),
    db.delete(t.sections).where(eq(t.sections.userId, id)),
    db.delete(t.categories).where(eq(t.categories.userId, id)),
    db.delete(t.apiUsage).where(eq(t.apiUsage.userId, id)),
    db.delete(t.sessions).where(eq(t.sessions.userId, id)),
    db.delete(t.users).where(eq(t.users.id, id)),
  ])
  // Sync bookkeeping has no foreign key; the cascade above only touches data
  // tables. Drop the feed after the deletes so its triggers cannot refill it.
  await db.run(sql`DELETE FROM sync_meta WHERE user_id = ${id}`)
  await db.run(sql`DELETE FROM sync_changes WHERE user_id = ${id}`)
}
