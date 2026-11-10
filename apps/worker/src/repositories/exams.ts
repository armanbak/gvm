import { desc, eq } from 'drizzle-orm'
import {
  aiExamGuideSchema,
  aiExamPackSchema,
  type AiExamGuide,
  type AiExamPack,
  type SaveExamGuideInput,
  type SaveExamPackInput,
  type SavedExamGuide,
  type SavedExamPack,
} from '@wortschatz/shared'
import { nowIso, ulid } from '../lib/ids'
import type { Db } from './db'
import * as t from './schema'

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

function toSavedGuide(row: typeof t.examGuides.$inferSelect): SavedExamGuide | null {
  const parsed = aiExamGuideSchema.safeParse(safeJson(row.guideJson))
  if (!parsed.success) return null
  return {
    id: row.id,
    title: row.title,
    provider: row.provider as SavedExamGuide['provider'],
    level: row.level as SavedExamGuide['level'],
    guide: parsed.data satisfies AiExamGuide,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function toSavedPack(row: typeof t.examPacks.$inferSelect): SavedExamPack | null {
  const parsed = aiExamPackSchema.safeParse(safeJson(row.packJson))
  if (!parsed.success) return null
  return {
    id: row.id,
    guideId: row.guideId,
    provider: row.provider as SavedExamPack['provider'],
    level: row.level as SavedExamPack['level'],
    theme: row.theme,
    pack: parsed.data satisfies AiExamPack,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

/** Saved guides, newest first; unreadable rows are skipped, never fatal. */
export async function listExamGuides(db: Db, userId: string): Promise<SavedExamGuide[]> {
  const rows = await db
    .select()
    .from(t.examGuides)
    .where(eq(t.examGuides.userId, userId))
    .orderBy(desc(t.examGuides.updatedAt))
    .limit(200)
  return rows.map(toSavedGuide).filter((entry): entry is SavedExamGuide => entry !== null)
}

export async function getExamGuide(
  db: Db,
  userId: string,
  id: string,
): Promise<SavedExamGuide | null> {
  const rows = await db.select().from(t.examGuides).where(eq(t.examGuides.id, id)).limit(1)
  const row = rows[0]
  if (!row || row.userId !== userId) return null
  return toSavedGuide(row)
}

export async function createExamGuide(
  db: Db,
  userId: string,
  input: SaveExamGuideInput,
): Promise<SavedExamGuide> {
  const now = nowIso()
  const id = ulid()
  await db.insert(t.examGuides).values({
    id,
    userId,
    title: input.guide.title,
    provider: input.guide.provider,
    level: input.guide.level,
    guideJson: JSON.stringify(input.guide),
    createdAt: now,
    updatedAt: now,
  })
  return {
    id,
    title: input.guide.title,
    provider: input.guide.provider,
    level: input.guide.level,
    guide: input.guide,
    createdAt: now,
    updatedAt: now,
  }
}

export async function deleteExamGuide(db: Db, userId: string, id: string): Promise<boolean> {
  const existing = await getExamGuide(db, userId, id)
  if (!existing) return false
  await db.delete(t.examGuides).where(eq(t.examGuides.id, id))
  return true
}

export async function listExamPacks(db: Db, userId: string): Promise<SavedExamPack[]> {
  const rows = await db
    .select()
    .from(t.examPacks)
    .where(eq(t.examPacks.userId, userId))
    .orderBy(desc(t.examPacks.updatedAt))
    .limit(200)
  return rows.map(toSavedPack).filter((entry): entry is SavedExamPack => entry !== null)
}

export async function getExamPack(
  db: Db,
  userId: string,
  id: string,
): Promise<SavedExamPack | null> {
  const rows = await db.select().from(t.examPacks).where(eq(t.examPacks.id, id)).limit(1)
  const row = rows[0]
  if (!row || row.userId !== userId) return null
  return toSavedPack(row)
}

export async function createExamPack(
  db: Db,
  userId: string,
  input: SaveExamPackInput,
): Promise<SavedExamPack> {
  const now = nowIso()
  const id = ulid()
  await db.insert(t.examPacks).values({
    id,
    userId,
    guideId: input.guideId ?? null,
    provider: input.pack.provider,
    level: input.pack.level,
    theme: input.pack.theme,
    packJson: JSON.stringify(input.pack),
    createdAt: now,
    updatedAt: now,
  })
  return {
    id,
    guideId: input.guideId ?? null,
    provider: input.pack.provider,
    level: input.pack.level,
    theme: input.pack.theme,
    pack: input.pack,
    createdAt: now,
    updatedAt: now,
  }
}

export async function deleteExamPack(db: Db, userId: string, id: string): Promise<boolean> {
  const existing = await getExamPack(db, userId, id)
  if (!existing) return false
  await db.delete(t.examPacks).where(eq(t.examPacks.id, id))
  return true
}
