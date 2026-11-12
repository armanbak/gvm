/**
 * Request-shaped schemas: pagination, list queries and the word actions the API
 * accepts. Split out of `schemas.ts` so that file stays about stored entities,
 * and so the URL/JSON wire format has one obvious home.
 */
import { z } from 'zod'
import { ARTICLES, CEFR_LEVELS, KNOWN_STATUSES, SORT_ORDERS, WORD_TYPES } from './constants'
import { idSchema, wordSchema, type StoredWord } from './schemas'

/* ---------- API envelopes ---------- */

export const paginationSchema = z.object({
  cursor: z.string().max(64).optional(),
  limit: z.number().int().min(1).max(200).default(50),
})

export const sectionWordsActionSchema = z.object({
  action: z.enum(['move', 'copy', 'remove']),
  wordIds: z.array(idSchema).min(1).max(500),
  targetSectionId: idSchema.optional(),
  targetSectionIds: z.array(idSchema).min(1).max(50).optional(),
  currentSectionId: idSchema.optional(),
  currentCategoryId: idSchema.optional(),
})
export type SectionWordsAction = z.infer<typeof sectionWordsActionSchema>

export const bulkWordsActionSchema = z.object({
  action: z.enum([
    'markImportant',
    'unmarkImportant',
    'markKnown',
    'markUnknown',
    'deleteAll',
    'smartDelete',
    'move',
    'copy',
    'removeFromSection',
  ]),
  wordIds: z.array(idSchema).min(1).max(500),
  targetSectionId: idSchema.optional(),
  targetSectionIds: z.array(idSchema).min(1).max(50).optional(),
  currentSectionId: idSchema.optional(),
  currentCategoryId: idSchema.optional(),
})
export type BulkWordsAction = z.infer<typeof bulkWordsActionSchema>

export const wordTypeFilterSchema = z.enum([...WORD_TYPES, 'all'])
export type WordTypeFilter = z.infer<typeof wordTypeFilterSchema>

/** Body of `POST /api/words`: the word itself plus the sections to file it under. */
export const createWordSchema = z.object({
  word: wordSchema,
  sectionIds: z.array(idSchema).max(50).default([]),
  /** Direct category filing, used when the Library is scoped to a category. */
  categoryIds: z.array(idSchema).max(50).default([]),
})

/* ---------- list query (serialised as URL search params by the Library) ---------- */

/**
 * Raw query string values, so the same schema parses `location.search` and the
 * worker's `c.req.query()` without the client having to coerce anything first.
 */
export const listQuerySchema = z.object({
  type: wordTypeFilterSchema.optional(),
  article: z.enum(['all', ...ARTICLES]).optional(),
  known: z.enum(['all', ...KNOWN_STATUSES]).optional(),
  important: z.enum(['0', '1']).optional(),
  cefr: z.enum(['all', ...CEFR_LEVELS]).optional(),
  multi: z.enum(['0', '1']).optional(),
  q: z.string().trim().max(120).optional(),
  sort: z.enum(SORT_ORDERS).optional(),
  sectionId: idSchema.optional(),
  categoryId: idSchema.optional(),
  cursor: z
    .string()
    .regex(/^\d{1,7}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
})
export type ListQuery = z.infer<typeof listQuerySchema>

/* ---------- word actions ---------- */

/**
 * One endpoint (`POST /api/words/actions`) accepts either payload: the section
 * detail page sends the narrow move/copy/remove shape, the Library's select-mode
 * action bar sends the wider bulk shape.
 */
export const wordActionSchema = z.union([sectionWordsActionSchema, bulkWordsActionSchema])
export type WordAction = z.infer<typeof wordActionSchema>

/* ---------- response shapes ---------- */

export interface WordPage {
  words: StoredWord[]
  nextCursor: string | null
}

/** What `POST /api/words/actions` reports back, so the toast can be precise. */
export const wordActionResultSchema = z.object({
  affected: z.number().int().min(0),
  deleted: z.number().int().min(0),
  unlinked: z.number().int().min(0),
})
export type WordActionResult = z.infer<typeof wordActionResultSchema>

/**
 * Serialises a list query for the wire, dropping absent values so an unset
 * filter never becomes the literal string "undefined".
 */
export function listQueryParams(query: ListQuery): Record<string, string> {
  const params: Record<string, string> = {}
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === '') continue
    params[key] = String(value)
  }
  return params
}
