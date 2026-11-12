import { and, desc, eq } from 'drizzle-orm'
import {
  aiReadingResponseSchema,
  type AiReadingResponse,
  type SavedReadingText,
  type SaveReadingTextInput,
} from '@wortschatz/shared'
import { nowIso, ulid } from '../lib/ids'
import { createCategory } from './categories'
import { runBatch, type Db } from './db'
import { createSection } from './sections'
import * as t from './schema'

/** Category that groups every saved reading text's own section. */
export const READING_CATEGORY_NAME = 'Reading'

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

function toSavedReadingText(row: typeof t.savedReadingTexts.$inferSelect): SavedReadingText | null {
  const parsed = aiReadingResponseSchema.safeParse(safeJson(row.readingJson))
  if (!parsed.success) return null
  return {
    id: row.id,
    title: row.title,
    level: row.level,
    topic: row.topic,
    reading: parsed.data satisfies AiReadingResponse,
    sectionId: row.sectionId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

/** Saved texts, newest first; unreadable rows are skipped, never fatal. */
export async function listSavedReadingTexts(db: Db, userId: string): Promise<SavedReadingText[]> {
  const rows = await db
    .select()
    .from(t.savedReadingTexts)
    .where(eq(t.savedReadingTexts.userId, userId))
    .orderBy(desc(t.savedReadingTexts.updatedAt))
    .limit(200)
  return rows.map(toSavedReadingText).filter((entry): entry is SavedReadingText => entry !== null)
}

export async function getSavedReadingText(
  db: Db,
  userId: string,
  id: string,
): Promise<SavedReadingText | null> {
  const rows = await db
    .select()
    .from(t.savedReadingTexts)
    .where(eq(t.savedReadingTexts.id, id))
    .limit(1)
  const row = rows[0]
  if (!row || row.userId !== userId) return null
  return toSavedReadingText(row)
}

/** Reuses one "Reading" category per user, creating it on first save. */
async function readingCategoryId(db: Db, userId: string): Promise<string> {
  const rows = await db
    .select({ id: t.categories.id })
    .from(t.categories)
    .where(and(eq(t.categories.userId, userId), eq(t.categories.name, READING_CATEGORY_NAME)))
    .limit(1)
  const existing = rows[0]
  if (existing) return existing.id
  const created = await createCategory(db, userId, {
    name: READING_CATEGORY_NAME,
    color: 'indigo',
  })
  return created.id
}

/**
 * Saves one passage and creates the section that will collect the words the
 * reader takes out of it. The section lives under the shared "Reading" category
 * so the library sidebar can group every saved text together.
 */
export async function createSavedReadingText(
  db: Db,
  userId: string,
  input: SaveReadingTextInput,
): Promise<SavedReadingText> {
  const categoryId = await readingCategoryId(db, userId)
  const section = await createSection(db, userId, categoryId, input.reading.title)
  if (!section) throw new Error('Could not create the reading section.')
  const now = nowIso()
  const id = ulid()
  const topic = input.topic.trim()
  await db.insert(t.savedReadingTexts).values({
    id,
    userId,
    title: input.reading.title,
    level: input.reading.level,
    topic,
    readingJson: JSON.stringify(input.reading),
    sectionId: section.id,
    createdAt: now,
    updatedAt: now,
  })
  return {
    id,
    title: input.reading.title,
    level: input.reading.level,
    topic,
    reading: input.reading,
    sectionId: section.id,
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * Removes the saved text together with its dedicated section. Only links are
 * dropped; words saved into the section stay in the library.
 */
export async function deleteSavedReadingText(db: Db, userId: string, id: string): Promise<boolean> {
  const existing = await getSavedReadingText(db, userId, id)
  if (!existing) return false
  await runBatch(db, [
    db.delete(t.savedReadingTexts).where(eq(t.savedReadingTexts.id, id)),
    db.delete(t.sectionWords).where(eq(t.sectionWords.sectionId, existing.sectionId)),
    db.delete(t.sections).where(eq(t.sections.id, existing.sectionId)),
  ])
  return true
}
