import { Hono } from 'hono'
import {
  FREE_BOOKS,
  bookHighlightInputSchema,
  bookHighlightUpdateSchema,
  bookProgressInputSchema,
  catalogSearchQuerySchema,
  countWords,
  gutenbergBookKey,
  gutenbergCoverUrl,
  gutenbergImportSchema,
  importBookSchema,
  isBookKey,
  parseGutenbergRef,
  type ShelfBook,
} from '@wortschatz/shared'
import { fetchGutenbergText, splitBookIntoChapters } from '../lib/gutenberg'
import { searchGutenbergCatalog } from '../lib/gutendex'
import { HttpError, badRequest, notFound } from '../lib/http'
import { readJson } from '../lib/parse'
import { ulid } from '../lib/ids'
import { requireUser } from '../middleware/guards'
import { getDb } from '../repositories/db'
import {
  createHighlight,
  deleteHighlight,
  deleteShelfBook,
  getBookMeta,
  getChapter,
  getShelfBook,
  listChapterMeta,
  listHighlights,
  listShelf,
  markOpened,
  saveBookMeta,
  saveChapters,
  saveProgress,
  searchChapters,
  updateHighlight,
  upsertShelfBook,
} from '../repositories/books'
import type { AppEnv } from '../types'

const MAX_SEARCH_CHARS = 120

function bookKeyParam(value: string): string {
  if (!isBookKey(value)) throw notFound('That book does not exist.')
  return value
}

async function requireShelf(db: ReturnType<typeof getDb>, userId: string, bookKey: string) {
  const book = await getShelfBook(db, userId, bookKey)
  if (!book) throw notFound('That book is not on your shelf.')
  return book
}

/** Imports a Gutenberg book, caching its chapters for every reader. */
async function ensureGutenbergBook(
  db: ReturnType<typeof getDb>,
  userId: string,
  gutenbergId: number,
): Promise<ShelfBook> {
  const bookKey = gutenbergBookKey(gutenbergId)
  const catalogue = FREE_BOOKS.find((book) => book.gutenbergId === gutenbergId)
  let chapters = await listChapterMeta(db, bookKey)

  if (chapters.length === 0) {
    let fetched
    try {
      fetched = await fetchGutenbergText(gutenbergId)
    } catch {
      throw new HttpError(
        502,
        'bad_gateway',
        'Projekt Gutenberg ist gerade nicht erreichbar. Versuche es später noch einmal.',
      )
    }
    const parts = splitBookIntoChapters(fetched.text)
    if (parts.length === 0) {
      throw new HttpError(502, 'bad_gateway', 'Dieser Text konnte nicht gelesen werden.')
    }
    await saveChapters(
      db,
      bookKey,
      parts.map((part) => ({ ...part, wordCount: countWords(part.text) })),
    )
    await saveBookMeta(db, bookKey, { title: fetched.title, author: fetched.author })
    chapters = await listChapterMeta(db, bookKey)
    if (chapters.length === 0) {
      throw new HttpError(502, 'bad_gateway', 'Dieser Text konnte nicht gespeichert werden.')
    }
    await upsertShelfBook(db, userId, {
      bookKey,
      source: 'gutenberg',
      sourceId: String(gutenbergId),
      title: catalogue?.title ?? fetched.title,
      author: catalogue?.author ?? fetched.author,
      level: catalogue?.level ?? null,
      description: catalogue?.description ?? `Projekt Gutenberg · Buch ${gutenbergId}`,
      coverUrl: gutenbergCoverUrl(gutenbergId),
      chapterCount: chapters.length,
      wordCount: chapters.reduce((total, chapter) => total + chapter.wordCount, 0),
    })
  } else {
    const existing = await getShelfBook(db, userId, bookKey)
    if (existing) {
      await markOpened(db, userId, bookKey)
    } else {
      const meta = await getBookMeta(db, bookKey)
      await upsertShelfBook(db, userId, {
        bookKey,
        source: 'gutenberg',
        sourceId: String(gutenbergId),
        title: catalogue?.title ?? meta?.title ?? `Projekt Gutenberg · Buch ${gutenbergId}`,
        author: catalogue?.author ?? meta?.author ?? '',
        level: catalogue?.level ?? null,
        description: catalogue?.description ?? `Projekt Gutenberg · Buch ${gutenbergId}`,
        coverUrl: gutenbergCoverUrl(gutenbergId),
        chapterCount: chapters.length,
        wordCount: chapters.reduce((total, chapter) => total + chapter.wordCount, 0),
      })
    }
  }

  const book = await getShelfBook(db, userId, bookKey)
  if (!book) throw new Error('The book could not be opened.')
  return book
}

/**
 * The reading room: a curated Gutenberg catalogue, a per-user shelf, cached
 * chapters, resume points and server-synced highlights. Uploaded books are
 * private to the account that imported them.
 */
export const booksRoutes = new Hono<AppEnv>()

booksRoutes.get('/catalog', requireUser, async (c) => {
  return c.json({ books: FREE_BOOKS }, 200, { 'Cache-Control': 'no-store' })
})

/**
 * Catalogue search across Project Gutenberg. An empty query filters the
 * curated shelf, so the same panel can browse by level without the network.
 */
booksRoutes.get('/catalog/search', requireUser, async (c) => {
  const parsed = catalogSearchQuerySchema.safeParse({
    q: c.req.query('q') ?? '',
    level: c.req.query('level') || undefined,
  })
  if (!parsed.success) throw badRequest('Use a shorter search and a valid level.')
  const { q, level } = parsed.data

  if (!q.trim()) {
    const curated = FREE_BOOKS.filter((book) => !level || book.level === level).map((book) => ({
      gutenbergId: book.gutenbergId,
      title: book.title,
      author: book.author,
      level: book.level,
      levelEstimated: false,
      description: book.description,
      coverUrl: book.coverUrl,
      tags: book.tags,
    }))
    return c.json({ books: curated }, 200, { 'Cache-Control': 'no-store' })
  }

  let hits
  try {
    hits = await searchGutenbergCatalog(q)
  } catch {
    throw new HttpError(
      502,
      'bad_gateway',
      'Die Buchsuche ist gerade nicht erreichbar. Versuche es später noch einmal.',
    )
  }
  const filtered = level ? hits.filter((hit) => hit.level === level) : hits
  return c.json({ books: filtered }, 200, { 'Cache-Control': 'no-store' })
})

booksRoutes.get('/', requireUser, async (c) => {
  const books = await listShelf(getDb(c.env), c.get('userId')!)
  return c.json({ books }, 200, { 'Cache-Control': 'no-store' })
})

booksRoutes.post('/import', requireUser, async (c) => {
  const input = await readJson(c.req.raw, importBookSchema)
  const db = getDb(c.env)
  const userId = c.get('userId')!
  const parts = splitBookIntoChapters(input.text)
  if (parts.length === 0) throw badRequest('Dieser Text enthält keinen lesbaren Inhalt.')
  const bookKey = `upload-${ulid()}`
  await saveChapters(
    db,
    bookKey,
    parts.map((part) => ({ ...part, wordCount: countWords(part.text) })),
  )
  const book = await upsertShelfBook(db, userId, {
    bookKey,
    source: 'upload',
    sourceId: null,
    title: input.title,
    author: input.author ?? '',
    level: input.level ?? null,
    description: 'Eigener Text',
    coverUrl: null,
    chapterCount: parts.length,
    wordCount: parts.reduce((total, part) => total + countWords(part.text), 0),
  })
  return c.json({ book }, 201, { 'Cache-Control': 'no-store' })
})

booksRoutes.post('/gutenberg', requireUser, async (c) => {
  const input = await readJson(c.req.raw, gutenbergImportSchema)
  const gutenbergId = parseGutenbergRef(input.ref)
  if (!gutenbergId) {
    throw badRequest('Gib eine Gutenberg-ID oder einen Link auf ein Buch ein.')
  }
  const db = getDb(c.env)
  const book = await ensureGutenbergBook(db, c.get('userId')!, gutenbergId)
  return c.json({ book }, 200, { 'Cache-Control': 'no-store' })
})

booksRoutes.put('/highlights/:id', requireUser, async (c) => {
  const input = await readJson(c.req.raw, bookHighlightUpdateSchema)
  const highlight = await updateHighlight(
    getDb(c.env),
    c.get('userId')!,
    c.req.param('id'),
    input,
  )
  if (!highlight) throw notFound('That highlight no longer exists.')
  return c.json({ highlight }, 200, { 'Cache-Control': 'no-store' })
})

booksRoutes.delete('/highlights/:id', requireUser, async (c) => {
  const removed = await deleteHighlight(getDb(c.env), c.get('userId')!, c.req.param('id'))
  if (!removed) throw notFound('That highlight no longer exists.')
  return c.json({ ok: true }, 200, { 'Cache-Control': 'no-store' })
})

booksRoutes.get('/:bookKey', requireUser, async (c) => {
  const bookKey = bookKeyParam(c.req.param('bookKey'))
  const db = getDb(c.env)
  const userId = c.get('userId')!
  const book = await requireShelf(db, userId, bookKey)
  const [chapters, highlights] = await Promise.all([
    listChapterMeta(db, bookKey),
    listHighlights(db, userId, bookKey),
  ])
  return c.json({ book, chapters, highlights }, 200, { 'Cache-Control': 'no-store' })
})

booksRoutes.get('/:bookKey/chapters/:index', requireUser, async (c) => {
  const bookKey = bookKeyParam(c.req.param('bookKey'))
  const index = Number(c.req.param('index'))
  if (!Number.isInteger(index) || index < 0) throw notFound('That chapter does not exist.')
  const db = getDb(c.env)
  const userId = c.get('userId')!
  await requireShelf(db, userId, bookKey)
  await markOpened(db, userId, bookKey)
  const chapter = await getChapter(db, bookKey, index)
  if (!chapter) throw notFound('That chapter does not exist.')
  return c.json({ chapter }, 200, { 'Cache-Control': 'no-store' })
})

booksRoutes.get('/:bookKey/search', requireUser, async (c) => {
  const bookKey = bookKeyParam(c.req.param('bookKey'))
  const query = (c.req.query('q') ?? '').trim().slice(0, MAX_SEARCH_CHARS)
  if (query.length < 2) return c.json({ hits: [] }, 200, { 'Cache-Control': 'no-store' })
  const db = getDb(c.env)
  await requireShelf(db, c.get('userId')!, bookKey)
  const hits = await searchChapters(db, bookKey, query)
  return c.json({ hits }, 200, { 'Cache-Control': 'no-store' })
})

booksRoutes.put('/:bookKey/progress', requireUser, async (c) => {
  const bookKey = bookKeyParam(c.req.param('bookKey'))
  const input = await readJson(c.req.raw, bookProgressInputSchema)
  const db = getDb(c.env)
  const userId = c.get('userId')!
  await requireShelf(db, userId, bookKey)
  const progress = await saveProgress(db, userId, bookKey, input)
  return c.json({ progress }, 200, { 'Cache-Control': 'no-store' })
})

booksRoutes.get('/:bookKey/highlights', requireUser, async (c) => {
  const bookKey = bookKeyParam(c.req.param('bookKey'))
  const db = getDb(c.env)
  const userId = c.get('userId')!
  await requireShelf(db, userId, bookKey)
  const highlights = await listHighlights(db, userId, bookKey)
  return c.json({ highlights }, 200, { 'Cache-Control': 'no-store' })
})

booksRoutes.post('/:bookKey/highlights', requireUser, async (c) => {
  const bookKey = bookKeyParam(c.req.param('bookKey'))
  const input = await readJson(c.req.raw, bookHighlightInputSchema)
  const db = getDb(c.env)
  const userId = c.get('userId')!
  await requireShelf(db, userId, bookKey)
  const highlight = await createHighlight(db, userId, bookKey, input)
  return c.json({ highlight }, 201, { 'Cache-Control': 'no-store' })
})

booksRoutes.delete('/:bookKey', requireUser, async (c) => {
  const bookKey = bookKeyParam(c.req.param('bookKey'))
  const removed = await deleteShelfBook(getDb(c.env), c.get('userId')!, bookKey)
  if (!removed) throw notFound('That book is not on your shelf.')
  return c.json({ ok: true }, 200, { 'Cache-Control': 'no-store' })
})
