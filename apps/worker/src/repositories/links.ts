import { and, eq, inArray, max, ne } from 'drizzle-orm'
import { nowIso } from '../lib/ids'
import { runBatch, type Db } from './db'
import * as t from './schema'

/** Highest existing `sort_order` per section, so new links land at the end. */
export async function linkOrders(
  db: Db,
  userId: string,
  sectionIds: string[],
): Promise<Map<string, number>> {
  const orders = new Map<string, number>()
  const unique = [...new Set(sectionIds)]
  if (!unique.length) return orders
  for (let i = 0; i < unique.length; i += 50) {
    const ids = unique.slice(i, i + 50)
    const rows = await db
      .select({ sectionId: t.sectionWords.sectionId, value: max(t.sectionWords.sortOrder) })
      .from(t.sectionWords)
      .where(and(eq(t.sectionWords.userId, userId), inArray(t.sectionWords.sectionId, ids)))
      .groupBy(t.sectionWords.sectionId)
    for (const row of rows) orders.set(row.sectionId, (row.value ?? -1) + 1)
  }
  return orders
}

/** Section ids a word is already linked to (read before the batch writes). */
async function currentLinks(
  db: Db,
  userId: string,
  wordIds: string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  if (!wordIds.length) return map
  for (let i = 0; i < wordIds.length; i += 50) {
    const ids = wordIds.slice(i, i + 50)
    const rows = await db
      .select({ wordId: t.sectionWords.wordId, sectionId: t.sectionWords.sectionId })
      .from(t.sectionWords)
      .where(and(eq(t.sectionWords.userId, userId), inArray(t.sectionWords.wordId, ids)))
    for (const row of rows) map.set(row.wordId, [...(map.get(row.wordId) ?? []), row.sectionId])
  }
  return map
}

/** Adds the missing links for `target`; existing links are left alone. */
export async function copyWords(
  db: Db,
  userId: string,
  wordIds: string[],
  targetSectionId: string,
): Promise<number> {
  return copyWordsToSections(db, userId, wordIds, [targetSectionId])
}

/** Adds the missing links for every target; existing links are left alone. */
export async function copyWordsToSections(
  db: Db,
  userId: string,
  wordIds: string[],
  targetSectionIds: string[],
): Promise<number> {
  const targets = [...new Set(targetSectionIds)]
  if (!wordIds.length || !targets.length) return 0
  const links = await currentLinks(db, userId, wordIds)
  const missing = targets.flatMap((sectionId) =>
    wordIds
      .filter((id) => !(links.get(id) ?? []).includes(sectionId))
      .map((wordId) => ({ wordId, sectionId })),
  )
  if (!missing.length) return 0
  const orders = await linkOrders(db, userId, targets)
  const now = nowIso()
  await runBatch(
    db,
    missing.map(({ wordId, sectionId }) =>
      db.insert(t.sectionWords).values({
        sectionId,
        wordId,
        userId,
        sortOrder: orders.get(sectionId) ?? 0,
        createdAt: now,
        updatedAt: now,
      }),
    ),
  )
  return missing.length
}

/**
 * Move: the word gains the target link and leaves the given scope. Without a
 * leave-list (whole-library view) it ends up with the target link only, i.e.
 * every other link is dropped. The target itself is never unlinked, so moving
 * onto a section the word already sits in changes nothing there.
 */
export async function moveWords(
  db: Db,
  userId: string,
  wordIds: string[],
  targetSectionId: string,
  leaveSectionIds?: string[],
): Promise<number> {
  if (!wordIds.length) return 0
  const added = await copyWords(db, userId, wordIds, targetSectionId)
  if (!leaveSectionIds) {
    for (let i = 0; i < wordIds.length; i += 50) {
      await db
        .delete(t.sectionWords)
        .where(
          and(
            eq(t.sectionWords.userId, userId),
            inArray(t.sectionWords.wordId, wordIds.slice(i, i + 50)),
            ne(t.sectionWords.sectionId, targetSectionId),
          ),
        )
    }
    return added
  }
  const leave = [...new Set(leaveSectionIds)].filter((id) => id !== targetSectionId)
  if (!leave.length) return added
  return added + (await unlinkWordsFromSections(db, userId, wordIds, leave))
}

/** Drops the link to one section (used by `remove` / `removeFromSection`). */
export async function unlinkWords(
  db: Db,
  userId: string,
  wordIds: string[],
  sectionId: string,
): Promise<number> {
  return unlinkWordsFromSections(db, userId, wordIds, [sectionId])
}

/** Drops the links to a set of sections, counting only words that had a link. */
export async function unlinkWordsFromSections(
  db: Db,
  userId: string,
  wordIds: string[],
  sectionIds: string[],
): Promise<number> {
  if (!wordIds.length || !sectionIds.length) return 0
  const before = await currentLinks(db, userId, wordIds)
  const linked = wordIds.filter((id) =>
    (before.get(id) ?? []).some((sectionId) => sectionIds.includes(sectionId)),
  )
  if (!linked.length) return 0
  for (let i = 0; i < linked.length; i += 50) {
    const wordChunk = linked.slice(i, i + 50)
    for (let j = 0; j < sectionIds.length; j += 50) {
      const sectionChunk = sectionIds.slice(j, j + 50)
      await db
        .delete(t.sectionWords)
        .where(
          and(
            eq(t.sectionWords.userId, userId),
            inArray(t.sectionWords.wordId, wordChunk),
            inArray(t.sectionWords.sectionId, sectionChunk),
          ),
        )
    }
  }
  return linked.length
}

/** Drops direct category links, counting only words that had one. */
export async function unlinkWordsFromCategories(
  db: Db,
  userId: string,
  wordIds: string[],
  categoryIds: string[],
): Promise<number> {
  if (!wordIds.length || !categoryIds.length) return 0
  const linked = new Set<string>()
  for (let i = 0; i < wordIds.length; i += 50) {
    const wordChunk = wordIds.slice(i, i + 50)
    for (let j = 0; j < categoryIds.length; j += 50) {
      const categoryChunk = categoryIds.slice(j, j + 50)
      const rows = await db
        .select({ wordId: t.categoryWords.wordId })
        .from(t.categoryWords)
        .where(
          and(
            eq(t.categoryWords.userId, userId),
            inArray(t.categoryWords.wordId, wordChunk),
            inArray(t.categoryWords.categoryId, categoryChunk),
          ),
        )
      for (const row of rows) linked.add(row.wordId)
      await db
        .delete(t.categoryWords)
        .where(
          and(
            eq(t.categoryWords.userId, userId),
            inArray(t.categoryWords.wordId, wordChunk),
            inArray(t.categoryWords.categoryId, categoryChunk),
          ),
        )
    }
  }
  return linked.size
}

/** Drops every direct category link a set of words has (whole-library move). */
export async function unlinkWordsFromAllCategories(
  db: Db,
  userId: string,
  wordIds: string[],
): Promise<number> {
  if (!wordIds.length) return 0
  let unlinked = 0
  for (let i = 0; i < wordIds.length; i += 50) {
    const wordChunk = wordIds.slice(i, i + 50)
    const rows = await db
      .select({ wordId: t.categoryWords.wordId })
      .from(t.categoryWords)
      .where(and(eq(t.categoryWords.userId, userId), inArray(t.categoryWords.wordId, wordChunk)))
    unlinked += new Set(rows.map((row) => row.wordId)).size
    await db
      .delete(t.categoryWords)
      .where(and(eq(t.categoryWords.userId, userId), inArray(t.categoryWords.wordId, wordChunk)))
  }
  return unlinked
}

/** Bulk importance / known-status toggle used by the select-mode action bar. */
export async function setWordFlags(
  db: Db,
  userId: string,
  wordIds: string[],
  patch: { isImportant?: boolean; knownStatus?: 'unknown' | 'known' },
): Promise<number> {
  if (!wordIds.length) return 0
  const owned: string[] = []
  for (let i = 0; i < wordIds.length; i += 50) {
    const ids = wordIds.slice(i, i + 50)
    const rows = await db
      .select({ id: t.words.id })
      .from(t.words)
      .where(and(eq(t.words.userId, userId), inArray(t.words.id, ids)))
    owned.push(...rows.map((row) => row.id))
  }
  if (!owned.length) return 0
  for (let i = 0; i < owned.length; i += 50) {
    const ids = owned.slice(i, i + 50)
    await db
      .update(t.words)
      .set({
        ...(patch.isImportant === undefined ? {} : { isImportant: patch.isImportant ? 1 : 0 }),
        ...(patch.knownStatus === undefined ? {} : { knownStatus: patch.knownStatus }),
        updatedAt: nowIso(),
      })
      .where(inArray(t.words.id, ids))
  }
  return owned.length
}
