import { and, desc, eq, sql } from 'drizzle-orm'
import {
  type BookChapter,
  type BookChapterMeta,
  type BookHighlight,
  type BookHighlightInput,
  type BookHighlightUpdate,
  type BookProgress,
  type BookProgressInput,
  type BookSearchHit,
  type CatalogBook,
  type ShelfBook,
  gutenbergIdFromKey,
  type BookSource,
} from '@wortschatz/shared'
import { nowIso, ulid } from '../lib/ids'
import type { Db } from './db'
import * as t from './schema'

interface ShelfInput {
  bookKey: string
  source: BookSource
  sourceId: string | null
  title: string
  author: string
  level: ShelfBook['level']
  description: string
  coverUrl: string | null
  chapterCount: number
  wordCount: number
}

function toProgress(row: typeof t.bookProgress.$inferSelect | undefined): BookProgress | null {
  if (!row) return null
  return {
    chapterIndex: row.chapterIndex,
    paragraphIndex: row.paragraphIndex,
    scrollRatio: row.scrollRatio,
    updatedAt: row.updatedAt,
  }
}

function toShelf(
  row: typeof t.userBooks.$inferSelect,
  progress: typeof t.bookProgress.$inferSelect | undefined,
): ShelfBook {
  return {
    bookKey: row.bookKey,
    source: row.source as BookSource,
    sourceId: row.sourceId,
    title: row.title,
    author: row.author,
    level: (row.level as ShelfBook['level']) ?? null,
    description: row.description,
    coverUrl: row.coverUrl,
    chapterCount: row.chapterCount,
    wordCount: row.wordCount,
    addedAt: row.addedAt,
    lastOpenedAt: row.lastOpenedAt,
    progress: toProgress(progress),
  }
}

/** Newest-opened first; books that were never opened sit at the end. */
export async function listShelf(db: Db, userId: string): Promise<ShelfBook[]> {
  const rows = await db
    .select()
    .from(t.userBooks)
    .where(eq(t.userBooks.userId, userId))
    .orderBy(desc(t.userBooks.lastOpenedAt), desc(t.userBooks.addedAt))
    .limit(300)
  const progressRows = await db
    .select()
    .from(t.bookProgress)
    .where(eq(t.bookProgress.userId, userId))
  const progress = new Map(progressRows.map((row) => [row.bookKey, row]))
  return rows.map((row) => toShelf(row, progress.get(row.bookKey)))
}

export async function getShelfBook(
  db: Db,
  userId: string,
  bookKey: string,
): Promise<ShelfBook | null> {
  const rows = await db
    .select()
    .from(t.userBooks)
    .where(and(eq(t.userBooks.userId, userId), eq(t.userBooks.bookKey, bookKey)))
    .limit(1)
  const row = rows[0]
  if (!row) return null
  const progressRows = await db
    .select()
    .from(t.bookProgress)
    .where(and(eq(t.bookProgress.userId, userId), eq(t.bookProgress.bookKey, bookKey)))
    .limit(1)
  return toShelf(row, progressRows[0])
}

/** Adds a book to the shelf and refreshes its cached metadata on every open. */
export async function upsertShelfBook(
  db: Db,
  userId: string,
  input: ShelfInput,
): Promise<ShelfBook> {
  const now = nowIso()
  await db
    .insert(t.userBooks)
    .values({
      id: ulid(),
      userId,
      bookKey: input.bookKey,
      source: input.source,
      sourceId: input.sourceId,
      title: input.title,
      author: input.author,
      level: input.level,
      description: input.description,
      coverUrl: input.coverUrl,
      chapterCount: input.chapterCount,
      wordCount: input.wordCount,
      addedAt: now,
      lastOpenedAt: now,
    })
    .onConflictDoUpdate({
      target: [t.userBooks.userId, t.userBooks.bookKey],
      set: {
        title: input.title,
        author: input.author,
        level: input.level,
        description: input.description,
        coverUrl: input.coverUrl,
        chapterCount: input.chapterCount,
        wordCount: input.wordCount,
        lastOpenedAt: now,
      },
    })
  const book = await getShelfBook(db, userId, input.bookKey)
  if (!book) throw new Error('The book could not be saved.')
  return book
}

/** Touches `last_opened_at` without changing the cached metadata. */
export async function markOpened(db: Db, userId: string, bookKey: string): Promise<void> {
  await db
    .update(t.userBooks)
    .set({ lastOpenedAt: nowIso() })
    .where(and(eq(t.userBooks.userId, userId), eq(t.userBooks.bookKey, bookKey)))
}

export async function shelfKeyExists(db: Db, bookKey: string): Promise<boolean> {
  const rows = await db
    .select({ id: t.userBooks.id })
    .from(t.userBooks)
    .where(eq(t.userBooks.bookKey, bookKey))
    .limit(1)
  return rows.length > 0
}

/** Uploaded chapters disappear with the last shelf row; shared texts stay. */
export async function deleteShelfBook(
  db: Db,
  userId: string,
  bookKey: string,
): Promise<boolean> {
  const existing = await getShelfBook(db, userId, bookKey)
  if (!existing) return false
  await db
    .delete(t.bookProgress)
    .where(and(eq(t.bookProgress.userId, userId), eq(t.bookProgress.bookKey, bookKey)))
  await db
    .delete(t.bookHighlights)
    .where(and(eq(t.bookHighlights.userId, userId), eq(t.bookHighlights.bookKey, bookKey)))
  await db
    .delete(t.userBooks)
    .where(and(eq(t.userBooks.userId, userId), eq(t.userBooks.bookKey, bookKey)))
  if (existing.source === 'upload' && !(await shelfKeyExists(db, bookKey))) {
    await db.delete(t.bookChapters).where(eq(t.bookChapters.bookKey, bookKey))
  }
  return true
}

export async function listChapterMeta(
  db: Db,
  bookKey: string,
): Promise<BookChapterMeta[]> {
  const rows = await db
    .select({
      index: t.bookChapters.chapterIndex,
      title: t.bookChapters.title,
      wordCount: t.bookChapters.wordCount,
    })
    .from(t.bookChapters)
    .where(eq(t.bookChapters.bookKey, bookKey))
    .orderBy(t.bookChapters.chapterIndex)
  return rows
}

export async function getChapter(
  db: Db,
  bookKey: string,
  index: number,
): Promise<BookChapter | null> {
  const rows = await db
    .select()
    .from(t.bookChapters)
    .where(
      and(eq(t.bookChapters.bookKey, bookKey), eq(t.bookChapters.chapterIndex, index)),
    )
    .limit(1)
  const row = rows[0]
  if (!row) return null
  return {
    index: row.chapterIndex,
    title: row.title,
    wordCount: row.wordCount,
    text: row.text,
  }
}

/** Full-text search across a book's cached chapters, one hit per chapter. */
export async function searchChapters(
  db: Db,
  bookKey: string,
  query: string,
  limit = 30,
): Promise<BookSearchHit[]> {
  const needle = query.trim()
  if (needle.length < 2) return []
  const rows = await db
    .select({
      chapterIndex: t.bookChapters.chapterIndex,
      title: t.bookChapters.title,
      text: t.bookChapters.text,
    })
    .from(t.bookChapters)
    .where(
      and(
        eq(t.bookChapters.bookKey, bookKey),
        sql`instr(lower(${t.bookChapters.text}), lower(${needle})) > 0`,
      ),
    )
    .orderBy(t.bookChapters.chapterIndex)
    .limit(limit)
  const lowerNeedle = needle.toLocaleLowerCase('de')
  return rows
    .map((row) => {
      const offset = row.text.toLocaleLowerCase('de').indexOf(lowerNeedle)
      if (offset < 0) return null
      const start = Math.max(0, offset - 90)
      const end = Math.min(row.text.length, offset + needle.length + 90)
      const snippet = `${start > 0 ? '…' : ''}${row.text.slice(start, end).replace(/\s+/g, ' ').trim()}${
        end < row.text.length ? '…' : ''
      }`
      return {
        chapterIndex: row.chapterIndex,
        chapterTitle: row.title,
        snippet,
        offset,
      }
    })
    .filter((hit): hit is BookSearchHit => hit !== null)
}

export interface CachedBookMeta {
  title: string
  author: string
}

export async function getBookMeta(db: Db, bookKey: string): Promise<CachedBookMeta | null> {
  const rows = await db
    .select({ title: t.bookMeta.title, author: t.bookMeta.author })
    .from(t.bookMeta)
    .where(eq(t.bookMeta.bookKey, bookKey))
    .limit(1)
  return rows[0] ?? null
}

export async function saveBookMeta(
  db: Db,
  bookKey: string,
  meta: CachedBookMeta,
): Promise<void> {
  await db
    .insert(t.bookMeta)
    .values({ bookKey, title: meta.title, author: meta.author })
    .onConflictDoUpdate({
      target: t.bookMeta.bookKey,
      set: { title: meta.title, author: meta.author },
    })
}

/** Stores a whole split book in batches; existing Gutenberg chapters win. */
export async function saveChapters(
  db: Db,
  bookKey: string,
  chapters: readonly { title: string; text: string; wordCount: number }[],
): Promise<void> {
  const rows = chapters.map((chapter, index) => ({
    bookKey,
    chapterIndex: index,
    title: chapter.title,
    text: chapter.text,
    wordCount: chapter.wordCount,
  }))
  for (let offset = 0; offset < rows.length; offset += 40) {
    const chunk = rows.slice(offset, offset + 40)
    await db.insert(t.bookChapters).values(chunk).onConflictDoNothing()
  }
}

export async function getProgress(
  db: Db,
  userId: string,
  bookKey: string,
): Promise<BookProgress | null> {
  const rows = await db
    .select()
    .from(t.bookProgress)
    .where(and(eq(t.bookProgress.userId, userId), eq(t.bookProgress.bookKey, bookKey)))
    .limit(1)
  return toProgress(rows[0])
}

export async function saveProgress(
  db: Db,
  userId: string,
  bookKey: string,
  input: BookProgressInput,
): Promise<BookProgress> {
  const now = nowIso()
  await db
    .insert(t.bookProgress)
    .values({
      userId,
      bookKey,
      chapterIndex: input.chapterIndex,
      paragraphIndex: input.paragraphIndex,
      scrollRatio: input.scrollRatio,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [t.bookProgress.userId, t.bookProgress.bookKey],
      set: {
        chapterIndex: input.chapterIndex,
        paragraphIndex: input.paragraphIndex,
        scrollRatio: input.scrollRatio,
        updatedAt: now,
      },
    })
  return {
    chapterIndex: input.chapterIndex,
    paragraphIndex: input.paragraphIndex,
    scrollRatio: input.scrollRatio,
    updatedAt: now,
  }
}

function toHighlight(row: typeof t.bookHighlights.$inferSelect): BookHighlight {
  return {
    id: row.id,
    bookKey: row.bookKey,
    chapterIndex: row.chapterIndex,
    paragraphIndex: row.paragraphIndex,
    start: row.startOffset,
    end: row.endOffset,
    text: row.text,
    color: row.color as BookHighlight['color'],
    note: row.note,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function listHighlights(
  db: Db,
  userId: string,
  bookKey: string,
): Promise<BookHighlight[]> {
  const rows = await db
    .select()
    .from(t.bookHighlights)
    .where(and(eq(t.bookHighlights.userId, userId), eq(t.bookHighlights.bookKey, bookKey)))
    .orderBy(
      t.bookHighlights.chapterIndex,
      t.bookHighlights.paragraphIndex,
      t.bookHighlights.startOffset,
    )
  return rows.map(toHighlight)
}

export async function createHighlight(
  db: Db,
  userId: string,
  bookKey: string,
  input: BookHighlightInput,
): Promise<BookHighlight> {
  const now = nowIso()
  const row = {
    id: ulid(),
    userId,
    bookKey,
    chapterIndex: input.chapterIndex,
    paragraphIndex: input.paragraphIndex,
    startOffset: input.start,
    endOffset: input.end,
    text: input.text,
    color: input.color ?? 'yellow',
    note: input.note ?? null,
    createdAt: now,
    updatedAt: now,
  }
  await db.insert(t.bookHighlights).values(row)
  return toHighlight(row)
}

export async function updateHighlight(
  db: Db,
  userId: string,
  id: string,
  input: BookHighlightUpdate,
): Promise<BookHighlight | null> {
  const rows = await db
    .select()
    .from(t.bookHighlights)
    .where(eq(t.bookHighlights.id, id))
    .limit(1)
  const row = rows[0]
  if (!row || row.userId !== userId) return null
  await db
    .update(t.bookHighlights)
    .set({
      ...(input.color === undefined ? {} : { color: input.color }),
      ...(input.note === undefined ? {} : { note: input.note }),
      updatedAt: nowIso(),
    })
    .where(eq(t.bookHighlights.id, id))
  const updated = (await db.select().from(t.bookHighlights).where(eq(t.bookHighlights.id, id)).limit(1))[0]
  return updated ? toHighlight(updated) : null
}

export async function deleteHighlight(
  db: Db,
  userId: string,
  id: string,
): Promise<boolean> {
  const rows = await db
    .select({ userId: t.bookHighlights.userId })
    .from(t.bookHighlights)
    .where(eq(t.bookHighlights.id, id))
    .limit(1)
  if (!rows[0] || rows[0].userId !== userId) return false
  await db.delete(t.bookHighlights).where(eq(t.bookHighlights.id, id))
  return true
}

/** Catalog metadata is code-owned; the worker only needs its source id. */
export function catalogIdOf(bookKey: string): number | null {
  return gutenbergIdFromKey(bookKey)
}

export type { CatalogBook }
