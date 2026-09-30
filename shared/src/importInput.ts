/**
 * Reading text a human pasted or dropped. Two export shapes are accepted, the
 * same fence-stripping turns any chat answer into JSON, and every failure comes
 * back as an issue that names the word and the field so a person can fix it.
 */
import { z } from 'zod'
import { KNOWN_STATUSES, MAX_IMPORT_WORDS } from './constants'
import { aiWordSchema, type AiWord } from './ai'
import { nullableText } from './schemas'
import {
  EXPORT_FORMAT,
  entryKey,
  exportEntrySchema,
  exportWrapperSchema,
  type ExportEntry,
  type ExportWrapper,
  type ImportPlacement,
} from './exportFormat'

export interface ParseIssue {
  path: string
  message: string
  line?: number
  /** 1-based position of the offending word, when a path points into a list. */
  word?: number
}

export interface ParseResult<T> {
  ok: boolean
  data?: T
  issues: ParseIssue[]
}

export function toParseIssue(issue: z.core.$ZodIssue): ParseIssue {
  const path = issue.path.map(String)
  const word = wordNumberOf(path)
  return {
    path: path.length ? path.join('.') : '(root)',
    message: issue.message,
    ...(word ? { word } : {}),
  }
}

/** `words.3.…` and `categories.0.sections.1.words.3.…` both mean word four. */
function wordNumberOf(path: string[]): number | undefined {
  const at = path.lastIndexOf('words')
  const index = at >= 0 ? Number(path[at + 1]) : Number.NaN
  return Number.isInteger(index) && index >= 0 ? index + 1 : undefined
}

/** JSON.parse messages carry a character offset; turn it into a 1-based line. */
export function jsonErrorInfo(error: unknown, source: string): { message: string; line?: number } {
  const message = error instanceof Error ? error.message : 'Invalid JSON.'
  // Current engines name the line directly; older ones only give an offset.
  const named = /line (\d+)/i.exec(message)
  if (named?.[1]) return { message, line: Number(named[1]) }
  const offset = /position (\d+)/.exec(message)
  if (!offset?.[1]) return { message }
  return { message, line: source.slice(0, Number(offset[1])).split('\n').length }
}

/**
 * A chat answer rarely is pure JSON: models wrap it in fences and prose. The
 * first `{` and the last `}` are the document, everything else is commentary.
 */
export function stripJsonFences(text: string): string {
  const trimmed = text.trim()
  const start = trimmed.indexOf('{')
  const end = trimmed.lastIndexOf('}')
  if (start === -1 || end === -1 || end < start) return trimmed
  return trimmed.slice(start, end + 1)
}

/** The export wrapper and a bare `{"words": [...]}` answer are both welcome. */
const pastedEntrySchema = aiWordSchema.extend({
  isImportant: z.boolean().optional(),
  knownStatus: z.enum(KNOWN_STATUSES).optional(),
  notes: nullableText(2000).optional(),
})
const pastedAnswerSchema = z.object({
  words: z.array(pastedEntrySchema).max(MAX_IMPORT_WORDS),
})

export interface ImportInput {
  entries: ExportEntry[]
  /** Where each word was filed, keyed by `entryKey`. Empty for a bare answer. */
  placements: Record<string, ImportPlacement[]>
  /** Present only when the pasted text was a full export file. */
  wrapper?: ExportWrapper
}

/**
 * Reads either export shape and merges words that appear twice, unioning where
 * each copy lived. Nothing is returned unless the whole document validates.
 */
export function parseImportInput(text: string): ParseResult<ImportInput> {
  const unfenced = stripJsonFences(text)
  if (!unfenced.trim()) {
    return { ok: false, issues: [{ path: 'input', message: 'Paste something first.' }] }
  }
  let json: unknown
  try {
    json = JSON.parse(unfenced)
  } catch (error) {
    const { message, line } = jsonErrorInfo(error, unfenced)
    return { ok: false, issues: [{ path: 'json', message, line }] }
  }

  // The two shapes are told apart by the marker the export file always carries;
  // that way the issues shown are the ones the reader can actually act on.
  if (isRecord(json) && json['format'] === EXPORT_FORMAT) {
    const wrapper = exportWrapperSchema.safeParse(json)
    if (!wrapper.success) return { ok: false, issues: wrapper.error.issues.map(toParseIssue) }
    return fromWrapper(wrapper.data)
  }

  const answer = pastedAnswerSchema.safeParse(json)
  if (!answer.success) {
    return { ok: false, issues: answer.error.issues.map(toParseIssue) }
  }
  if (answer.data.words.length === 0) {
    return { ok: false, issues: [{ path: 'words', message: 'The AI returned no words.' }] }
  }
  const entries = answer.data.words.map((word) =>
    exportEntrySchema.parse({
      ...word,
      isImportant: word.isImportant ?? false,
      knownStatus: word.knownStatus ?? 'unknown',
    }),
  )
  return { ok: true, data: mergeEntries(entries, {}), issues: [] }
}

function fromWrapper(wrapper: ExportWrapper): ParseResult<ImportInput> {
  const flat = flattenWrapper(wrapper)
  return { ok: true, data: mergeEntries(flat.entries, flat.placements), issues: [] }
}

/**
 * The folder tree flattened into words plus where each one was filed. The worker
 * runs this on restore, so a file means exactly the same thing on both sides.
 */
export function flattenWrapper(wrapper: ExportWrapper): {
  entries: ExportEntry[]
  placements: Record<string, ImportPlacement[]>
} {
  const entries: ExportEntry[] = []
  const placements: Record<string, ImportPlacement[]> = {}
  const push = (entry: ExportEntry, placement?: ImportPlacement) => {
    entries.push(entry)
    const key = entryKey(entry)
    if (!placement) {
      placements[key] ??= []
      return
    }
    placements[key] = dedupePlacements([...(placements[key] ?? []), placement])
  }
  for (const category of wrapper.categories) {
    for (const section of category.sections) {
      for (const entry of section.words) {
        push(entry, { category: category.name, color: category.color, section: section.name })
      }
    }
  }
  for (const entry of wrapper.words) push(entry)
  return { entries, placements }
}

/**
 * One word per key: the first copy wins the content, every place it was filed
 * is kept, which is what makes a multi-section export restore as one word.
 */
export function mergeEntries(
  entries: ExportEntry[],
  placements: Record<string, ImportPlacement[]>,
): ImportInput {
  const merged: ExportEntry[] = []
  const seen = new Set<string>()
  const out: Record<string, ImportPlacement[]> = {}
  for (const entry of entries) {
    const key = entryKey(entry)
    const incoming = placements[key] ?? []
    if (seen.has(key)) {
      out[key] = dedupePlacements([...(out[key] ?? []), ...incoming])
      continue
    }
    seen.add(key)
    merged.push(entry)
    out[key] = dedupePlacements(incoming)
  }
  return { entries: merged, placements: out }
}

export function dedupePlacements(list: ImportPlacement[]): ImportPlacement[] {
  const seen = new Set<string>()
  return list.filter((placement) => {
    const key = `${placement.category}|${placement.section}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** Raw model output, padded out with the two flags the library owns. */
export function entriesFromAiWords(words: AiWord[]): ExportEntry[] {
  return words.map((word) => ({ ...word, isImportant: false, knownStatus: 'unknown' }))
}

/** A whole export file as the Import page sees it: words, already de-duplicated. */
export function importInputFromWrapper(wrapper: ExportWrapper): ImportInput {
  const flat = flattenWrapper(wrapper)
  return mergeEntries(flat.entries, flat.placements)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
