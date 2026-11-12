/**
 * Free-book reading: the curated public-domain catalogue and every wire shape
 * the reader and the worker share. Catalogue entries point at Project
 * Gutenberg; the worker fetches the text once and caches the chapters in D1,
 * so reader features never depend on Gutenberg being reachable.
 */
import { z } from 'zod'
import { CEFR_LEVELS, type CefrLevel } from './constants'
import { HIGHLIGHT_COLORS, type HighlightColor } from './settings'

/** A pasted or uploaded book is capped so one request cannot fill D1. */
export const MAX_BOOK_TEXT_CHARS = 1_500_000
export const MAX_BOOK_CHAPTERS = 200
export const MAX_CHAPTER_CHARS = 120_000
export const MAX_BOOK_TITLE_CHARS = 200
export const MAX_BOOK_AUTHOR_CHARS = 200
export const MAX_BOOK_HIGHLIGHT_CHARS = 4000
export const MAX_BOOK_HIGHLIGHT_NOTE_CHARS = 2000
export const MAX_TRANSLATION_TEXT_CHARS = 3000

export const BOOK_SOURCES = ['gutenberg', 'upload'] as const
export type BookSource = (typeof BOOK_SOURCES)[number]

/** Public-domain German books chosen for learners, not a complete catalogue. */
export interface CatalogBook {
  bookKey: string
  gutenbergId: number
  title: string
  author: string
  level: CefrLevel
  description: string
  coverUrl: string
  tags: string[]
}

/** `gutenberg-22367`: the colon-free key keeps URLs and route params simple. */
export function gutenbergBookKey(gutenbergId: number): string {
  return `gutenberg-${gutenbergId}`
}

export function gutenbergIdFromKey(bookKey: string): number | null {
  const match = /^gutenberg-(\d{1,8})$/.exec(bookKey)
  if (!match) return null
  const id = Number(match[1])
  return Number.isInteger(id) && id > 0 ? id : null
}

/**
 * Accepts a bare Gutenberg id, an `/ebooks/22367` link or a
 * `pg22367.txt` file link. Returns null for anything else, so the UI can
 * explain the accepted forms.
 */
export function parseGutenbergRef(value: string): number | null {
  const text = value.trim()
  if (/^\d{1,8}$/.test(text)) {
    const id = Number(text)
    return id > 0 ? id : null
  }
  const match = /(?:ebooks\/|cache\/epub\/|files\/|(?:^|\/)pg)(\d{1,8})(?:[./-]|$)/i.exec(text)
  if (!match) return null
  const id = Number(match[1])
  return id > 0 ? id : null
}

/** Gutenberg's cover image for an ebook id. */
export function gutenbergCoverUrl(gutenbergId: number): string {
  return `https://www.gutenberg.org/cache/epub/${gutenbergId}/pg${gutenbergId}.cover.medium.jpg`
}

function catalogBook(
  gutenbergId: number,
  title: string,
  author: string,
  level: CefrLevel,
  description: string,
  tags: string[],
): CatalogBook {
  return {
    bookKey: gutenbergBookKey(gutenbergId),
    gutenbergId,
    title,
    author,
    level,
    description,
    coverUrl: gutenbergCoverUrl(gutenbergId),
    tags,
  }
}

/**
 * Gutenberg ids are stable. Levels are deliberately approximate: classics are
 * harder than their length suggests because of old vocabulary and syntax, so
 * the catalogue calls them a guide rather than a promise.
 */
export const FREE_BOOKS: readonly CatalogBook[] = [
  catalogBook(
    7500,
    'Heidis Lehr- und Wanderjahre',
    'Johanna Spyri',
    'B1',
    'Heidi wächst bei ihrem Großvater in den Bergen auf. Klare Sätze, viel Alltag und Landschaft — ein guter erster Roman auf Deutsch.',
    ['Roman', 'Jugend', 'einfach'],
  ),
  catalogBook(
    20050,
    'Märchen der Gebrüder Grimm',
    'Jacob und Wilhelm Grimm',
    'B1',
    'Bekannte Märchen in kurzen Kapiteln. Die alte Sprache ist stellenweise ungewohnt, aber jede Geschichte steht für sich.',
    ['Märchen', 'kurz', 'Kinder'],
  ),
  catalogBook(
    24571,
    'Der Struwwelpeter',
    'Heinrich Hoffmann',
    'A2',
    'Kurze gereimte Geschichten mit Bildern. Wenig Text, klare Wiederholungen — gut zum ersten Lesen.',
    ['Kinderbuch', 'Gedichte', 'kurz'],
  ),
  catalogBook(
    22367,
    'Die Verwandlung',
    'Franz Kafka',
    'B2',
    'Kafkas kurze Erzählung über Gregor Samsa: ein Mann erwacht als Käfer. Kurz genug für ein erstes Ganzes Buch, aber sprachlich anspruchsvoll.',
    ['Erzählung', 'Klassiker', 'kurz'],
  ),
  catalogBook(
    69327,
    'Der Prozess',
    'Franz Kafka',
    'C1',
    'Josef K. wird ohne Grund angeklagt. Ein Klassiker der Moderne mit langen, verschachtelten Sätzen — gut für fortgeschrittene Leser.',
    ['Roman', 'Klassiker'],
  ),
  catalogBook(
    5323,
    'Effi Briest',
    'Theodor Fontane',
    'C1',
    'Fontanes Gesellschaftsroman über Ehe, Ehre und Gesellschaft im 19. Jahrhundert. Reich an Alltagssprache und Dialogen.',
    ['Roman', 'Klassiker'],
  ),
  catalogBook(
    7205,
    'Also sprach Zarathustra',
    'Friedrich Nietzsche',
    'C1',
    'Philosophische Prosa mit bildhafter Sprache. Eher für Leser gedacht, die Sprache selbst als Lernstoff genießen.',
    ['Philosophie', 'Klassiker'],
  ),
]

export const importBookSchema = z.object({
  title: z.string().trim().min(1).max(MAX_BOOK_TITLE_CHARS),
  author: z.string().trim().max(MAX_BOOK_AUTHOR_CHARS).optional().default(''),
  level: z.enum(CEFR_LEVELS).nullable().optional(),
  text: z.string().min(1).max(MAX_BOOK_TEXT_CHARS),
})
export type ImportBookInput = z.infer<typeof importBookSchema>

/** A bare Gutenberg id, an `/ebooks/22367` link or a `pg22367.txt` link. */
export const gutenbergImportSchema = z.object({
  ref: z.string().trim().min(1).max(400),
})
export type GutenbergImportInput = z.infer<typeof gutenbergImportSchema>

/** Colon-free keys used in URLs: `gutenberg-22367` or `upload-<ulid>`. */
export const BOOK_KEY_PATTERN = /^(?:gutenberg-\d{1,8}|upload-[0-9A-HJKMNP-TV-Z]{26})$/

export function isBookKey(value: string): boolean {
  return BOOK_KEY_PATTERN.test(value)
}

export const bookProgressInputSchema = z.object({
  chapterIndex: z.number().int().min(0).max(MAX_BOOK_CHAPTERS - 1),
  paragraphIndex: z.number().int().min(0).max(100_000),
  scrollRatio: z.number().min(0).max(1).default(0),
})
export type BookProgressInput = z.infer<typeof bookProgressInputSchema>

export const bookHighlightInputSchema = z
  .object({
    chapterIndex: z.number().int().min(0).max(MAX_BOOK_CHAPTERS - 1),
    paragraphIndex: z.number().int().min(0).max(100_000),
    start: z.number().int().min(0).max(MAX_CHAPTER_CHARS),
    end: z.number().int().min(1).max(MAX_CHAPTER_CHARS),
    text: z.string().min(1).max(MAX_BOOK_HIGHLIGHT_CHARS),
    color: z.enum(HIGHLIGHT_COLORS).optional(),
    note: z.string().max(MAX_BOOK_HIGHLIGHT_NOTE_CHARS).nullable().optional(),
  })
  .refine((value) => value.end > value.start, {
    path: ['end'],
    message: 'The highlight must end after it starts.',
  })
export type BookHighlightInput = z.infer<typeof bookHighlightInputSchema>

export const bookHighlightUpdateSchema = z.object({
  color: z.enum(HIGHLIGHT_COLORS).optional(),
  note: z.string().max(MAX_BOOK_HIGHLIGHT_NOTE_CHARS).nullable().optional(),
})
export type BookHighlightUpdate = z.infer<typeof bookHighlightUpdateSchema>

export interface BookProgress {
  chapterIndex: number
  paragraphIndex: number
  scrollRatio: number
  updatedAt: string
}

export interface BookChapterMeta {
  index: number
  title: string
  wordCount: number
}

export interface BookChapter extends BookChapterMeta {
  text: string
}

export interface ShelfBook {
  bookKey: string
  source: BookSource
  sourceId: string | null
  title: string
  author: string
  level: CefrLevel | null
  description: string
  coverUrl: string | null
  chapterCount: number
  wordCount: number
  addedAt: string
  lastOpenedAt: string | null
  progress: BookProgress | null
}

export interface BookHighlight {
  id: string
  bookKey: string
  chapterIndex: number
  paragraphIndex: number
  start: number
  end: number
  text: string
  color: HighlightColor
  note: string | null
  createdAt: string
  updatedAt: string
}

export interface BookSearchHit {
  chapterIndex: number
  chapterTitle: string
  snippet: string
  offset: number
}

/**
 * A result from an online catalogue search (Gutendex), before the book is
 * added to the shelf. `level` is an estimate for an uncurated book.
 */
export interface BookCatalogHit {
  gutenbergId: number
  title: string
  author: string
  level: CefrLevel
  /** True when the level is a rough guess rather than curated metadata. */
  levelEstimated: boolean
  description: string
  coverUrl: string
  tags: string[]
}

export const MAX_CATALOG_QUERY_CHARS = 120

export const catalogSearchQuerySchema = z.object({
  q: z.string().trim().max(MAX_CATALOG_QUERY_CHARS).optional().default(''),
  level: z.enum(CEFR_LEVELS).optional(),
})
export type CatalogSearchQuery = z.infer<typeof catalogSearchQuerySchema>

/** Rough word count used for catalogue cards and progress copy. */
export function countWords(text: string): number {
  return (text.match(/[\p{L}\p{N}]+/gu) ?? []).length
}

/** Splits a chapter body into stable paragraph blocks for the reader. */
export function splitParagraphs(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n+/)
    .map((paragraph) => paragraph.replace(/[ \t]+\n/g, '\n').trim())
    .filter(Boolean)
}
