import { and, asc, eq, inArray, max } from 'drizzle-orm'
import type { Section } from '@wortschatz/shared'
import { nowIso, ulid } from '../lib/ids'
import { runBatch, type Db } from './db'
import * as t from './schema'

function toSection(row: typeof t.sections.$inferSelect): Section {
  return {
    id: row.id,
    categoryId: row.categoryId,
    name: row.name,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

/** Every section of the user, ordered so the sidebar can render category groups. */
export async function listSections(db: Db, userId: string): Promise<Section[]> {
  const rows = await db
    .select()
    .from(t.sections)
    .where(eq(t.sections.userId, userId))
    .orderBy(asc(t.sections.categoryId), asc(t.sections.sortOrder), asc(t.sections.name))
  return rows.map(toSection)
}

export async function getSection(db: Db, userId: string, id: string): Promise<Section | null> {
  const rows = await db.select().from(t.sections).where(eq(t.sections.id, id)).limit(1)
  const row = rows[0]
  return row && row.userId === userId ? toSection(row) : null
}

/** Ids of every section filed under a category, scoped to the user. */
export async function sectionIdsByCategory(
  db: Db,
  userId: string,
  categoryId: string,
): Promise<string[]> {
  const rows = await db
    .select({ id: t.sections.id })
    .from(t.sections)
    .where(and(eq(t.sections.userId, userId), eq(t.sections.categoryId, categoryId)))
  return rows.map((row) => row.id)
}

async function nextSortOrder(db: Db, categoryId: string): Promise<number> {
  const [row] = await db
    .select({ value: max(t.sections.sortOrder) })
    .from(t.sections)
    .where(eq(t.sections.categoryId, categoryId))
  return (row?.value ?? 0) + 1
}

export async function createSection(
  db: Db,
  userId: string,
  categoryId: string,
  name: string,
): Promise<Section | null> {
  const now = nowIso()
  const id = ulid()
  const sortOrder = await nextSortOrder(db, categoryId)
  await db
    .insert(t.sections)
    .values({ id, userId, categoryId, name, sortOrder, createdAt: now, updatedAt: now })
  return { id, categoryId, name, sortOrder, createdAt: now, updatedAt: now }
}

export async function updateSection(
  db: Db,
  userId: string,
  id: string,
  patch: { categoryId?: string; name?: string; sortOrder?: number },
): Promise<Section | null> {
  const existing = await getSection(db, userId, id)
  if (!existing) return null
  const now = nowIso()
  const next = {
    categoryId: patch.categoryId ?? existing.categoryId,
    name: patch.name ?? existing.name,
    sortOrder: patch.sortOrder ?? existing.sortOrder,
  }
  await db
    .update(t.sections)
    .set({ ...next, updatedAt: now })
    .where(eq(t.sections.id, id))
  return { ...next, id, createdAt: existing.createdAt, updatedAt: now }
}

/** Drops the section and its links; the words themselves stay in the library. */
export async function deleteSection(db: Db, userId: string, id: string): Promise<boolean> {
  const existing = await getSection(db, userId, id)
  if (!existing) return false
  await runBatch(db, [
    db.delete(t.sectionWords).where(eq(t.sectionWords.sectionId, id)),
    db.delete(t.sections).where(eq(t.sections.id, id)),
  ])
  return true
}

/**
 * Rewrites the front-to-back order of every section in one category.
 * Returns null when the category is not yours or the id list is not exactly
 * the category's sections (no more, no fewer, same category).
 */
export async function reorderSections(
  db: Db,
  userId: string,
  categoryId: string,
  sectionIds: string[],
): Promise<Section[] | null> {
  const rows = await db
    .select()
    .from(t.sections)
    .where(and(eq(t.sections.userId, userId), eq(t.sections.categoryId, categoryId)))
  if (!rows.length) return null
  const owned = new Set(rows.map((row) => row.id))
  if (sectionIds.length !== owned.size || !sectionIds.every((id) => owned.has(id))) return null
  const now = nowIso()
  await runBatch(
    db,
    sectionIds.map((id, index) =>
      db.update(t.sections).set({ sortOrder: index, updatedAt: now }).where(eq(t.sections.id, id)),
    ),
  )
  const order = new Map(sectionIds.map((id, index) => [id, index] as const))
  return rows
    .map(toSection)
    .map((section) => ({ ...section, sortOrder: order.get(section.id)!, updatedAt: now }))
    .sort((a, b) => a.sortOrder - b.sortOrder)
}

/** Sections referenced by an id list, scoped to the user (for bulk validation). */
export async function ownedSectionIds(db: Db, userId: string, ids: string[]): Promise<string[]> {
  if (!ids.length) return []
  const rows = await db
    .select({ id: t.sections.id })
    .from(t.sections)
    .where(and(eq(t.sections.userId, userId), inArray(t.sections.id, ids)))
  return rows.map((row) => row.id)
}

/**
 * Renames the section filed under `oldName` in one category to `newName`.
 * Used to keep a video's library section in sync when its user-chosen name
 * changes. Matching is case-insensitive; when the target name already exists
 * (or nothing matches) nothing is renamed and null is returned.
 */
export async function renameSectionByName(
  db: Db,
  userId: string,
  categoryId: string,
  oldName: string,
  newName: string,
): Promise<Section | null> {
  const rows = await db
    .select()
    .from(t.sections)
    .where(and(eq(t.sections.userId, userId), eq(t.sections.categoryId, categoryId)))
  const oldClean = oldName.trim().toLowerCase()
  const newClean = newName.trim()
  if (!oldClean || !newClean) return null
  if (rows.some((row) => row.name.toLowerCase() === newClean.toLowerCase())) return null
  const match = rows.find((row) => row.name.toLowerCase() === oldClean)
  if (!match) return null
  const now = nowIso()
  await db.update(t.sections).set({ name: newClean, updatedAt: now }).where(eq(t.sections.id, match.id))
  return { ...toSection(match), name: newClean, updatedAt: now }
}
