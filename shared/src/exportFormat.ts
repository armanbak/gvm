/**
 * The export file format: one JSON document that nests categories, sections and
 * words in the very shape `shared/prompt.ts` asks Gemini to produce, plus the two
 * flags the library owns. A file is therefore equally valid as an AI answer, a
 * spreadsheet source and a restorable backup.
 *
 * This module is the single source of truth — the worker writes it, the import
 * page validates it and the CSV exporter is derived from it.
 */
import { z } from 'zod'
import { CATEGORY_COLOR_KEYS, KNOWN_STATUSES, MAX_IMPORT_WORDS } from './constants'
import { aiDetailsSchema, aiWordSchemaFlexible, aiWordToWord, type AiDetails } from './ai'
import { idSchema, nullableText, settingsSchema, wordSchema, type Word } from './schemas'

export const EXPORT_FORMAT = 'wortschatz-export'
export const EXPORT_VERSION = 1

/**
 * A word as the model writes it, plus `isImportant`, `knownStatus` and notes.
 * Validated with the flexible refinement: entries with empty optional fields
 * (e.g. adjectives without a superlative) must travel through backups,
 * review lists and commits exactly like fully specified ones.
 */
export const exportEntrySchema = aiWordSchemaFlexible.extend({
  /**
   * The stored word this entry came from, written by the exporter only. It is
   * what lets a restore tell two words with the same lemma apart while still
   * folding the copies a multi-section word has in the file. Older files do not
   * have it, so readers fall back to the entry's content.
   */
  id: idSchema.optional(),
  isImportant: z.boolean(),
  knownStatus: z.enum(KNOWN_STATUSES),
  notes: nullableText(2000).optional(),
})
export type ExportEntry = z.infer<typeof exportEntrySchema>

export const exportSectionSchema = z.object({
  name: z.string().trim().min(1).max(60),
  words: z.array(exportEntrySchema).max(MAX_IMPORT_WORDS),
})
export type ExportSection = z.infer<typeof exportSectionSchema>

export const exportCategorySchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.enum(CATEGORY_COLOR_KEYS),
  sections: z.array(exportSectionSchema).max(2000),
})
export type ExportCategory = z.infer<typeof exportCategorySchema>

export const exportWrapperSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.literal(EXPORT_VERSION),
  exportedAt: z.string().max(40),
  scope: z.enum(['backup', 'selection']),
  settings: settingsSchema.optional(),
  categories: z.array(exportCategorySchema).max(300),
  /** Words with no section, so a flat library still round-trips losslessly. */
  words: z.array(exportEntrySchema).max(MAX_IMPORT_WORDS).default([]),
})
export type ExportWrapper = z.infer<typeof exportWrapperSchema>

/** Every word in a file, wherever it happens to sit in the folder tree. */
export function countWrapperWords(wrapper: ExportWrapper): number {
  const seen = new Set<string>()
  const add = (entry: ExportEntry) => seen.add(entryFileKey(entry))
  for (const entry of wrapper.words) add(entry)
  for (const category of wrapper.categories) {
    for (const section of category.sections) {
      for (const entry of section.words) add(entry)
    }
  }
  return seen.size
}

/* ------------------------------- queries ------------------------------- */

export const EXPORT_SCOPES = ['library', 'category', 'section', 'selection'] as const
export type ExportScope = (typeof EXPORT_SCOPES)[number]

/** `GET /api/export?scope=library|category|section|selection&id=&ids=` */
export const exportQuerySchema = z
  .object({
    scope: z.enum(EXPORT_SCOPES),
    id: idSchema.optional(),
    /** Comma-separated word ids, only for `scope=selection`. */
    ids: z.string().max(40_000).optional(),
  })
  .superRefine((query, ctx) => {
    const needs = (ok: boolean, path: string, message: string) => {
      if (!ok) ctx.addIssue({ code: 'custom', path: [path], message })
    }
    if (query.scope === 'category' || query.scope === 'section') {
      needs(Boolean(query.id), 'id', `A ${query.scope} export needs an id.`)
    }
    if (query.scope === 'selection') {
      needs(Boolean(query.ids?.trim()), 'ids', 'A selection export needs some word ids.')
    }
  })
export type ExportQuery = z.infer<typeof exportQuerySchema>

/** Only the parameters the scope actually uses, so no `?id=undefined` leaks out. */
export function exportQueryParams(query: ExportQuery): Record<string, string> {
  const params: Record<string, string> = { scope: query.scope }
  if (query.id) params.id = query.id
  if (query.ids) params.ids = query.ids
  return params
}

export function splitIds(ids: string | undefined): string[] {
  return (ids ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, MAX_IMPORT_WORDS)
}

/* ------------------------------ import commit --------------------------- */

export const importChoiceSchema = z.enum(['add', 'skip', 'keepBoth', 'replace', 'linkOnly'])
export type ImportChoice = z.infer<typeof importChoiceSchema>

export const importPlacementSchema = z.object({
  category: z.string().trim().min(1).max(60),
  color: z.enum(CATEGORY_COLOR_KEYS),
  section: z.string().trim().min(1).max(60),
})
export type ImportPlacement = z.infer<typeof importPlacementSchema>

export const importItemSchema = z.object({
  entry: exportEntrySchema,
  choice: importChoiceSchema.default('add'),
  existingId: idSchema.optional(),
  placements: z.array(importPlacementSchema).max(50).optional(),
})
export type ImportItem = z.infer<typeof importItemSchema>

export const importTargetSchema = z
  .object({
    sectionId: idSchema.optional(),
    categoryId: idSchema.optional(),
    newCategoryName: z.string().trim().min(1).max(60).optional(),
    newCategoryColor: z.enum(CATEGORY_COLOR_KEYS).optional(),
    newSectionName: z.string().trim().min(1).max(60).optional(),
  })
  .superRefine((target, ctx) => {
    if (!target.newSectionName) return
    const hasCategory = Boolean(target.categoryId || target.newCategoryName)
    if (!hasCategory) {
      ctx.addIssue({
        code: 'custom',
        path: ['newCategoryName'],
        message: 'A new section needs a category to live in.',
      })
    }
  })
export type ImportTarget = z.infer<typeof importTargetSchema>

/** Body of `POST /api/import/commit`: nothing is written before this arrives. */
export const importCommitSchema = z.object({
  items: z.array(importItemSchema).min(1).max(MAX_IMPORT_WORDS),
  target: importTargetSchema.optional(),
})
export type ImportCommit = z.infer<typeof importCommitSchema>

export interface CommitResult {
  added: number
  replaced: number
  skipped: number
  linked: number
  /** Folders the commit had to create, so a restore can report the whole tree. */
  categories: number
  sections: number
  sectionId?: string
  categoryId?: string
}

/* --------------------------------- keys --------------------------------- */

function articleOf(details: unknown): string {
  if (typeof details !== 'object' || details === null || !('article' in details)) return ''
  const article = (details as { article?: unknown }).article
  return typeof article === 'string' && article ? `|${article}` : ''
}

/** Same strip as `nounLemma`: the model often returns "die Frau" as lemma. */
const LEADING_ARTICLE = /^(der|die|das)\s+/iu

/**
 * Duplicate identity: `type | lowercased lemma`, plus the article for nouns.
 * The AI word and the stored word share one key, so the import page can compare
 * a file against the library without converting either side first. A leading
 * article is stripped like saving does, so "die Frau" keys as stored "Frau".
 */
export function entryKey(entry: { type: string; lemma: string; details: unknown }): string {
  const noun = entry.type === 'noun'
  const lemma = entry.lemma.trim().toLowerCase()
  const stripped = noun ? lemma.replace(LEADING_ARTICLE, '') : lemma
  const article = noun ? articleOf(entry.details) : ''
  return `${entry.type}|${stripped}${article}`
}

export function wordKey(word: { type: string; lemma: string; details: unknown }): string {
  return entryKey(word)
}

/** JSON with object keys sorted, so equal entries stringify identically. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
      .join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/**
 * Identity of one word inside an import file. The exporter's stored id keeps
 * two words with the same lemma/type apart; a file without ids falls back to the
 * entry's own content. Copies of one multi-section word are identical, so they
 * share this key and still restore as one word.
 */
export function entryFileKey(entry: ExportEntry): string {
  return entry.id ? `id:${entry.id}` : `entry:${stableJson(entry)}`
}

/* -------------------------- word <-> export entry ----------------------- */

const emptyDetails = (): AiDetails => aiDetailsSchema.parse({})

function toAiDetails(word: Word): AiDetails {
  // Every variant only carries a subset of the flat AI object; the empty
  // details fill in the rest so the round trip through `pickDetails` is exact.
  return { ...emptyDetails(), ...word.details }
}

/** One stored word in the export/AI shape. Round-trips through `entryToWord`. */
export function wordToEntry(word: Word & { id?: string }): ExportEntry {
  return exportEntrySchema.parse({
    ...(word.id ? { id: word.id } : {}),
    lemma: word.lemma,
    type: word.type,
    cefrLevel: word.cefrLevel,
    details: toAiDetails(word),
    meanings: word.meanings.map((meaning) => ({
      isMain: meaning.isMain,
      persian: meaning.persian,
      persianNote: meaning.persianNote,
      germanExplanation: meaning.germanExplanation,
      preposition: meaning.preposition,
      prepositionCase: meaning.prepositionCase,
      similarWords: meaning.similarWords.map((similar) => ({
        word: similar.word,
        differenceFa: similar.differenceFa,
      })),
      examples: meaning.examples.map((example) => ({
        de: example.german,
      })),
    })),
    needsReview: false,
    reviewNote: null,
    isImportant: word.isImportant,
    knownStatus: word.knownStatus,
    notes: word.notes,
  })
}

/** An export/AI entry back into a word the editor and the API understand. */
export function entryToWord(entry: ExportEntry): Word {
  const { id: _id, isImportant, knownStatus, notes, ...ai } = entry
  return wordSchema.parse({
    ...aiWordToWord(ai),
    isImportant,
    knownStatus,
    notes: notes ?? null,
  })
}
