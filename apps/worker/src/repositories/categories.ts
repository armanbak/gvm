import { and, asc, eq, inArray, max } from 'drizzle-orm'
import type { Category } from '@wortschatz/shared'
import { nowIso, ulid } from '../lib/ids'
import { runBatch, type Db } from './db'
import * as t from './schema'

function toCategory(row: typeof t.categories.$inferSelect): Category {
  return {
    id: row.id,
    name: row.name,
    color: row.color as Category['color'],
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function listCategories(db: Db, userId: string): Promise<Category[]> {
  const rows = await db
    .select()
    .from(t.categories)
    .where(eq(t.categories.userId, userId))
    .orderBy(asc(t.categories.sortOrder), asc(t.categories.name))
  return rows.map(toCategory)
}

/** Ownership check that every category route runs before it touches a row. */
export async function getCategory(db: Db, userId: string, id: string): Promise<Category | null> {
  const rows = await db.select().from(t.categories).where(eq(t.categories.id, id)).limit(1)
  const row = rows[0]
  return row && row.userId === userId ? toCategory(row) : null
}

/** Categories referenced by an id list, scoped to the user (bulk validation). */
export async function ownedCategoryIds(db: Db, userId: string, ids: string[]): Promise<string[]> {
  if (!ids.length) return []
  const rows = await db
    .select({ id: t.categories.id })
    .from(t.categories)
    .where(and(eq(t.categories.userId, userId), inArray(t.categories.id, ids)))
  return rows.map((row) => row.id)
}

async function nextSortOrder(db: Db, userId: string): Promise<number> {
  const [row] = await db
    .select({ value: max(t.categories.sortOrder) })
    .from(t.categories)
    .where(eq(t.categories.userId, userId))
  return (row?.value ?? 0) + 1
}

export async function createCategory(
  db: Db,
  userId: string,
  input: { name: string; color: string },
): Promise<Category> {
  const now = nowIso()
  const id = ulid()
  const sortOrder = await nextSortOrder(db, userId)
  await db.insert(t.categories).values({
    id,
    userId,
    name: input.name,
    color: input.color,
    sortOrder,
    createdAt: now,
    updatedAt: now,
  })
  return {
    id,
    name: input.name,
    color: input.color as Category['color'],
    sortOrder,
    createdAt: now,
    updatedAt: now,
  }
}

export async function updateCategory(
  db: Db,
  userId: string,
  id: string,
  patch: { name?: string; color?: Category['color']; sortOrder?: number },
): Promise<Category | null> {
  const existing = await getCategory(db, userId, id)
  if (!existing) return null
  const now = nowIso()
  const next = {
    name: patch.name ?? existing.name,
    color: patch.color ?? existing.color,
    sortOrder: patch.sortOrder ?? existing.sortOrder,
  }
  await db
    .update(t.categories)
    .set({ ...next, updatedAt: now })
    .where(eq(t.categories.id, id))
  return { ...next, id, createdAt: existing.createdAt, updatedAt: now }
}

/**
 * Deletes the category together with its sections and their section links.
 * Words are deliberately kept: they belong to the library, not to the folder.
 */
export async function deleteCategory(db: Db, userId: string, id: string): Promise<boolean> {
  const existing = await getCategory(db, userId, id)
  if (!existing) return false
  const owned = await db
    .select({ id: t.sections.id })
    .from(t.sections)
    .where(eq(t.sections.categoryId, id))
  const sectionIds = owned.map((row) => row.id)
  if (sectionIds.length) {
    await runBatch(db, [
      db.delete(t.sectionWords).where(inArray(t.sectionWords.sectionId, sectionIds)),
      db.delete(t.categoryWords).where(eq(t.categoryWords.categoryId, id)),
      db.delete(t.sections).where(eq(t.sections.categoryId, id)),
    ])
  } else {
    await db.delete(t.categoryWords).where(eq(t.categoryWords.categoryId, id))
  }
  await db.delete(t.categories).where(eq(t.categories.id, id))
  return true
}
