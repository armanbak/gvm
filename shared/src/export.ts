/**
 * The legacy `wortschatz-export/v1` backup shape and the three parsers behind
 * the Import page's first attempts: a pasted model answer, a plain word list and
 * a backup file. Reading a human's text lives in `importInput.ts`; the current
 * export file itself is described in `exportFormat.ts`.
 */
import { z } from 'zod'
import { MAX_IMPORT_WORDS } from './constants'
import { aiResponseSchema, type AiResponse } from './ai'
import { categorySchema, idSchema, sectionSchema, settingsSchema, wordSchema } from './schemas'
import {
  dedupePlacements,
  jsonErrorInfo,
  mergeEntries,
  stripJsonFences,
  toParseIssue,
  type ImportInput,
  type ParseResult,
} from './importInput'
import { entryFileKey, wordToEntry, type ExportEntry, type ImportPlacement } from './exportFormat'

/** A word plus the identity fields the backup needs to restore it. */
export const exportWordSchema = z.intersection(
  wordSchema,
  z.object({
    id: idSchema,
    sectionIds: z.array(idSchema).max(50),
    /** Direct category links; older backup files do not have them. */
    categoryIds: z.array(idSchema).max(50).optional(),
    createdAt: z.string().max(40),
    updatedAt: z.string().max(40),
  }),
)
export type ExportWord = z.infer<typeof exportWordSchema>

export const wortschatzExportSchema = z.object({
  version: z.literal('wortschatz-export/v1'),
  exportedAt: z.string().max(40).optional(),
  categories: z.array(categorySchema).max(300),
  sections: z.array(sectionSchema).max(2000),
  words: z.array(exportWordSchema).max(MAX_IMPORT_WORDS),
  settings: settingsSchema.optional(),
})
export type WortschatzExport = z.infer<typeof wortschatzExportSchema>

export type ImportMode = 'merge' | 'replace'

/** Body of `POST /api/backup`: the file plus how to apply it. */
export const backupImportSchema = z.object({
  backup: wortschatzExportSchema,
  mode: z.enum(['merge', 'replace']).default('merge'),
})
export type BackupImport = z.infer<typeof backupImportSchema>

export interface ImportCounts {
  categories: number
  sections: number
  words: number
  skipped: number
}

/* --------------------------- AI paste tab --------------------------- */

/** Parses the JSON produced by any model and validates it against the AI schema. */
export function parseAiResult(text: string): ParseResult<AiResponse> {
  const unfenced = stripJsonFences(text)
  if (!unfenced.trim()) {
    return { ok: false, issues: [{ path: 'input', message: 'Paste the AI answer first.' }] }
  }
  let json: unknown
  try {
    json = JSON.parse(unfenced)
  } catch (error) {
    const { message, line } = jsonErrorInfo(error, unfenced)
    return { ok: false, issues: [{ path: 'json', message, line }] }
  }
  const parsed = aiResponseSchema.safeParse(json)
  if (!parsed.success) {
    return { ok: false, issues: parsed.error.issues.map(toParseIssue) }
  }
  if (parsed.data.words.length === 0) {
    return { ok: false, issues: [{ path: 'words', message: 'The AI returned no words.' }] }
  }
  if (parsed.data.words.length > MAX_IMPORT_WORDS) {
    return {
      ok: false,
      issues: [{ path: 'words', message: `Too many words (limit ${MAX_IMPORT_WORDS}).` }],
    }
  }
  return { ok: true, data: parsed.data, issues: [] }
}

/* --------------------------- word list tab --------------------------- */

/** Splits comma/newline separated German words into a clean, ordered list. */
export function parseWordList(text: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of text.split(/[\n,;]+/)) {
    const word = raw.trim().replace(/\s+/g, ' ')
    if (!word) continue
    const key = word.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(word)
    if (out.length >= MAX_IMPORT_WORDS) break
  }
  return out
}

/* -------------------------- backup file tab -------------------------- */

export function parseBackup(text: string): ParseResult<WortschatzExport> {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (error) {
    return {
      ok: false,
      issues: [{ path: 'json', message: error instanceof Error ? error.message : 'Invalid JSON.' }],
    }
  }
  const parsed = wortschatzExportSchema.safeParse(json)
  if (!parsed.success) {
    return { ok: false, issues: parsed.error.issues.map(toParseIssue) }
  }
  return { ok: true, data: parsed.data, issues: [] }
}

/**
 * An old backup, flattened into the same shape the review screen expects. The
 * file's own folders become placements, so a merge reads like any other import
 * instead of silently skipping everything the reader already has.
 */
export function importInputFromLegacy(backup: WortschatzExport): ImportInput {
  const sectionOf = new Map(backup.sections.map((section) => [section.id, section]))
  const categoryOf = new Map(backup.categories.map((category) => [category.id, category]))
  const entries: ExportEntry[] = []
  const placements: Record<string, ImportPlacement[]> = {}

  for (const word of backup.words) {
    const entry = wordToEntry(word)
    entries.push(entry)
    const key = entryFileKey(entry)
    const file: ImportPlacement[] = []
    for (const sectionId of word.sectionIds) {
      const section = sectionOf.get(sectionId)
      const category = section ? categoryOf.get(section.categoryId) : undefined
      if (section && category) {
        file.push({ category: category.name, color: category.color, section: section.name })
      }
    }
    placements[key] = dedupePlacements([...(placements[key] ?? []), ...file])
  }
  return mergeEntries(entries, placements)
}
