/**
 * Backup format (`wortschatz-export/v1`), CSV export and the three import
 * parsers used by the Import page: pasted AI JSON, a plain word list, and a
 * backup file.
 */
import { z } from 'zod'
import { MAX_IMPORT_WORDS } from './constants'
import { aiResponseSchema, type AiResponse } from './ai'
import {
  categorySchema,
  idSchema,
  sectionSchema,
  settingsSchema,
  wordSchema,
  type StoredWord,
} from './schemas'

/** A word plus the identity fields the backup needs to restore it. */
export const exportWordSchema = z.intersection(
  wordSchema,
  z.object({
    id: idSchema,
    sectionIds: z.array(idSchema).max(50),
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

/* ------------------------------- CSV ------------------------------- */

function csvCell(value: string): string {
  return /[";\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/** Spreadsheet-friendly export: one row per word with its main meaning. */
export function wordsToCsv(words: StoredWord[]): string {
  const header = [
    'lemma',
    'type',
    'article',
    'plural',
    'cefr',
    'known',
    'important',
    'persian',
    'german_explanation',
    'sections',
    'notes',
  ]
  const rows = words.map((w) => {
    const main = w.meanings.find((m) => m.isMain) ?? w.meanings[0]!
    const noun = w.type === 'noun' ? w.details : null
    return [
      w.lemma,
      w.type,
      noun?.article ?? '',
      noun?.plural ?? '',
      w.cefrLevel ?? '',
      w.knownStatus,
      w.isImportant ? 'yes' : 'no',
      main.persian,
      main.germanExplanation,
      w.sectionIds.join(' | '),
      w.notes ?? '',
    ]
      .map((cell) => csvCell(String(cell)))
      .join(';')
  })
  return [header.join(';'), ...rows].join('\n')
}

/* --------------------------- AI paste tab --------------------------- */

export interface ParseIssue {
  path: string
  message: string
  line?: number
}

export interface ParseResult<T> {
  ok: boolean
  data?: T
  issues: ParseIssue[]
}

/** Parses the JSON produced by any model and validates it against the AI schema. */
export function parseAiResult(text: string): ParseResult<AiResponse> {
  const trimmed = text.trim()
  if (!trimmed) {
    return { ok: false, issues: [{ path: 'input', message: 'Paste the AI answer first.' }] }
  }
  const unfenced = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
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

function toParseIssue(issue: z.core.$ZodIssue): ParseIssue {
  return {
    path: issue.path.length ? issue.path.map(String).join('.') : '(root)',
    message: issue.message,
  }
}

/** JSON.parse messages carry a character offset; turn it into a 1-based line. */
function jsonErrorInfo(error: unknown, source: string): { message: string; line?: number } {
  const message = error instanceof Error ? error.message : 'Invalid JSON.'
  const match = /position (\d+)/.exec(message)
  if (!match?.[1]) return { message }
  const line = source.slice(0, Number(match[1])).split('\n').length
  return { message, line }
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
