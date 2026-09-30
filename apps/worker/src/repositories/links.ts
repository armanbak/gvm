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
  if (!sectionIds.length) return orders
  const rows = await db
    .select({ sectionId: t.sectionWords.sectionId, value: max(t.sectionWords.sortOrder) })
    .from(t.sectionWords)
    .where(and(eq(t.sectionWords.userId, userId), inArray(t.sectionWords.sectionId, sectionIds)))
    .groupBy(t.sectionWords.sectionId)
  for (const row of rows) orders.set(row.sectionId, (row.value ?? -1) + 1)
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
  const rows = await db
    .select({ wordId: t.sectionWords.wordId, sectionId: t.sectionWords.sectionId })
    .from(t.sectionWords)
    .where(and(eq(t.sectionWords.userId, userId), inArray(t.sectionWords.wordId, wordIds)))
  for (const row of rows) map.set(row.wordId, [...(map.get(row.wordId) ?? []), row.sectionId])
  return map
}

/** Adds the missing links for `target`; existing links are left alone. */
export async function copyWords(
  db: Db,
  userId: string,
  wordIds: string[],
  targetSectionId: string,
): Promise<number> {
  if (!wordIds.length) return 0
  const links = await currentLinks(db, userId, wordIds)
  const missing = wordIds.filter((id) => !(links.get(id) ?? []).includes(targetSectionId))
  if (!missing.length) return 0
  const orders = await linkOrders(db, userId, [targetSectionId])
  const now = nowIso()
  await runBatch(
    db,
    missing.map((wordId) =>
      db.insert(t.sectionWords).values({
        sectionId: targetSectionId,
        wordId,
        userId,
        sortOrder: orders.get(targetSectionId) ?? 0,
        createdAt: now,
        updatedAt: now,
      }),
    ),
  )
  return missing.length
}

/** Ends up with the target link only: drops every other section link. */
export async function moveWords(
  db: Db,
  userId: string,
  wordIds: string[],
  targetSectionId: string,
): Promise<number> {
  if (!wordIds.length) return 0
  const added = await copyWords(db, userId, wordIds, targetSectionId)
  await db
    .delete(t.sectionWords)
    .where(
      and(
        eq(t.sectionWords.userId, userId),
        inArray(t.sectionWords.wordId, wordIds),
        ne(t.sectionWords.sectionId, targetSectionId),
      ),
    )
  return added
}

/** Drops the link to one section (used by `remove` / `removeFromSection`). */
export async function unlinkWords(
  db: Db,
  userId: string,
  wordIds: string[],
  sectionId: string,
): Promise<number> {
  if (!wordIds.length) return 0
  const before = await currentLinks(db, userId, wordIds)
  const linked = wordIds.filter((id) => (before.get(id) ?? []).includes(sectionId))
  if (!linked.length) return 0
  await db
    .delete(t.sectionWords)
    .where(
      and(
        eq(t.sectionWords.userId, userId),
        inArray(t.sectionWords.wordId, linked),
        eq(t.sectionWords.sectionId, sectionId),
      ),
    )
  return linked.length
}

/** Bulk importance / known-status toggle used by the select-mode action bar. */
export async function setWordFlags(
  db: Db,
  userId: string,
  wordIds: string[],
  patch: { isImportant?: boolean; knownStatus?: 'unknown' | 'known' },
): Promise<number> {
  if (!wordIds.length) return 0
  const owned = await db
    .select({ id: t.words.id })
    .from(t.words)
    .where(and(eq(t.words.userId, userId), inArray(t.words.id, wordIds)))
  if (!owned.length) return 0
  await db
    .update(t.words)
    .set({
      ...(patch.isImportant === undefined ? {} : { isImportant: patch.isImportant ? 1 : 0 }),
      ...(patch.knownStatus === undefined ? {} : { knownStatus: patch.knownStatus }),
      updatedAt: nowIso(),
    })
    .where(
      inArray(
        t.words.id,
        owned.map((row) => row.id),
      ),
    )
  return owned.length
}
