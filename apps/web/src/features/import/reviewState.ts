import {
  dedupePlacements,
  entryFileKey,
  entryKey,
  type ExportEntry,
  type ImportChoice,
  type ImportItem,
  type ImportPlacement,
} from '@wortschatz/shared'

/** One line of the review list: what it is, whether to take it, and how. */
export interface ReviewRow {
  key: string
  entry: ExportEntry
  selected: boolean
  choice: ImportChoice
  existingId?: string
}

export interface ExistingKey {
  key: string
  id: string
}

/**
 * The row's own identity, separate from its duplicate key and its file key.
 * An exported id is stable across edits; without one the position in the list
 * keeps two same-lemma rows apart without remounting a row as the reader types.
 */
function rowKey(entry: ExportEntry, index: number): string {
  return entry.id ? `id:${entry.id}` : `${entryKey(entry)}#${index}`
}

/** Everything starts checked; a word the library already has starts on Skip. */
export function buildRows(entries: ExportEntry[], existing: ExistingKey[]): ReviewRow[] {
  const known = new Map(existing.map((row) => [row.key, row.id]))
  return entries.map((entry, index) => {
    // Two different words may share a lemma, and both need their own row.
    const key = rowKey(entry, index)
    const existingId = known.get(entryKey(entry))
    return {
      key,
      entry,
      selected: true,
      choice: existingId ? 'skip' : 'add',
      ...(existingId ? { existingId } : {}),
    }
  })
}

/**
 * Merges freshly fetched entries into the rows the user already sees.
 * Existing rows (with their checkbox, duplicate choice and manual edits) are
 * kept untouched; only genuinely new keys are appended. Used by explicit
 * "Retry failed words" so good results are never wiped by a retry.
 */
export function mergeReviewRows(
  prev: ReviewRow[],
  entries: ExportEntry[],
  existing: ExistingKey[],
): ReviewRow[] {
  const known = new Map(existing.map((row) => [row.key, row.id]))
  const seen = new Set(prev.map((row) => entryFileKey(row.entry)))
  const out = [...prev]
  for (const entry of entries) {
    // Retry means "fetch the words that did not come back", so an entry the
    // list already shows is skipped rather than appended twice. File identity,
    // not lemma identity: two senses may share a lemma and both still be new.
    const fileKey = entryFileKey(entry)
    if (seen.has(fileKey)) continue
    seen.add(fileKey)
    const existingId = known.get(entryKey(entry))
    out.push({
      key: rowKey(entry, out.length),
      entry,
      selected: true,
      choice: existingId ? 'skip' : 'add',
      ...(existingId ? { existingId } : {}),
    })
  }
  return out
}

/**
 * Applies a regenerated/proof-read entry to one row and re-checks its duplicate
 * status. The row keeps its own key, checkbox and focus; the duplicate choice is
 * kept only when it still points at the same library word. A re-collision with a
 * *different* library word resets to `skip` so a stale `replace` can never
 * hit the wrong word — the user re-chooses explicitly.
 */
export function refreshEntry(
  rows: ReviewRow[],
  oldKey: string,
  entry: ExportEntry,
  existing: ExistingKey[],
): ReviewRow[] {
  const known = new Map(existing.map((row) => [row.key, row.id]))
  return rows.map((row) => {
    if (row.key !== oldKey) return row
    const existingId = known.get(entryKey(entry))
    // Same library word: keep the user's choice. New or different duplicate:
    // park on `skip` so a stale `replace` can never hit the wrong word.
    const choice: ImportChoice = !existingId
      ? 'add'
      : existingId === row.existingId
        ? row.choice === 'add'
          ? 'skip'
          : row.choice
        : 'skip'
    return {
      ...row,
      entry,
      choice,
      ...(existingId ? { existingId } : { existingId: undefined }),
    }
  })
}

/**
 * Carries a row's folder placements to its new key after a regenerate/edit
 * changed the lemma, type or article. Without this the commit looks the
 * placements up under a key that no longer exists and the word silently
 * lands library-only.
 */
export function movePlacements(
  placements: Record<string, ImportPlacement[]>,
  oldKey: string,
  newKey: string,
): Record<string, ImportPlacement[]> {
  if (oldKey === newKey || !(oldKey in placements)) return placements
  const { [oldKey]: moved, ...rest } = placements
  return {
    ...rest,
    [newKey]: dedupePlacements([...(rest[newKey] ?? []), ...(moved ?? [])]),
  }
}

/** Folds freshly parsed placements into the review's working copy. */
export function mergePlacements(
  prev: Record<string, ImportPlacement[]>,
  next: Record<string, ImportPlacement[]>,
): Record<string, ImportPlacement[]> {
  const out = { ...prev }
  for (const [key, value] of Object.entries(next)) {
    out[key] = dedupePlacements([...(out[key] ?? []), ...value])
  }
  return out
}

/** Rows that will actually be written: checked, and not set to Skip. */
export function pendingRows(rows: ReviewRow[]): ReviewRow[] {
  return rows.filter((row) => row.selected && row.choice !== 'skip')
}

export function pendingCount(rows: ReviewRow[]): number {
  return pendingRows(rows).length
}

function replace(rows: ReviewRow[], key: string, patch: Partial<ReviewRow>): ReviewRow[] {
  return rows.map((row) => (row.key === key ? { ...row, ...patch } : row))
}

export function setSelected(rows: ReviewRow[], key: string, selected: boolean): ReviewRow[] {
  return replace(rows, key, { selected })
}

export function setAllSelected(rows: ReviewRow[], selected: boolean): ReviewRow[] {
  return rows.map((row) => ({ ...row, selected }))
}

export function setChoice(rows: ReviewRow[], key: string, choice: ImportChoice): ReviewRow[] {
  return replace(rows, key, { choice })
}

/** Duplicates only: how many rows match a word the library already has. */
export function existingCount(rows: ReviewRow[]): number {
  return rows.filter((row) => row.existingId).length
}

/** The four ways a duplicate can be handled; `add` is only for new words. */
export type DuplicateChoice = Exclude<ImportChoice, 'add'>

/**
 * Bulk duplicate handling: every row that matches a library word takes the
 * same choice. New words keep `add` — they were never duplicates.
 */
export function setChoiceForExisting(rows: ReviewRow[], choice: DuplicateChoice): ReviewRow[] {
  return rows.map((row) => (row.existingId ? { ...row, choice } : row))
}

export function patchEntry(rows: ReviewRow[], key: string, entry: ExportEntry): ReviewRow[] {
  return replace(rows, key, { entry })
}

/** Small facts a reader checks before importing: forms, level, meaning count. */
export function entryMetaChips(entry: ExportEntry): string[] {
  const chips: string[] = []
  const details = entry.details
  if (entry.type === 'noun') {
    if (details.plural) chips.push(`Plural: ${details.plural}`)
  }
  if (entry.type === 'verb') {
    if (details.mainVerb && details.mainVerb.toLowerCase() !== entry.lemma.toLowerCase()) {
      chips.push(`Base: ${details.mainVerb}`)
    }
    if (details.praeteritum) chips.push(`Präteritum: ${details.praeteritum}`)
    if (details.partizipPerfekt) {
      chips.push(`Partizip II: ${[details.auxiliary, details.partizipPerfekt].filter(Boolean).join(' ')}`)
    }
    if (details.isSeparable) chips.push('separable')
    if (details.isReflexive) {
      chips.push(`reflexive${details.reflexiveCase ? ` (${details.reflexiveCase})` : ''}`)
    }
  }
  if (entry.type === 'adjective') {
    if (details.comparative) chips.push(`Comparative: ${details.comparative}`)
    if (details.superlative) chips.push(`Superlative: ${details.superlative}`)
    if (details.opposite) chips.push(`Opposite: ${details.opposite}`)
  }
  if (entry.type === 'phrase' || entry.type === 'adverb' || entry.type === 'other') {
    if (details.register && details.register !== 'neutral') chips.push(details.register)
  }
  if (entry.cefrLevel) chips.push(entry.cefrLevel)
  if (entry.meanings.length > 1) chips.push(`${entry.meanings.length} meanings`)
  const similarCount = entry.meanings.reduce(
    (count, meaning) => count + (meaning.similarWords ?? []).length,
    0,
  )
  if (similarCount > 0) chips.push(`${similarCount} similar`)
  return chips
}

/** The main meaning is the one field a reader tweaks most, so it sits on the row. */
export function mainMeaning(entry: ExportEntry): string {
  return entry.meanings.find((meaning) => meaning.isMain)?.persian ?? ''
}

export function withMainMeaning(entry: ExportEntry, value: string): ExportEntry {
  return {
    ...entry,
    meanings: entry.meanings.map((meaning) =>
      meaning.isMain ? { ...meaning, persian: value } : meaning,
    ),
  }
}

/** The exact body `POST /api/import/commit` expects, in the order shown. */
export function toItems(
  rows: ReviewRow[],
  placements: Record<string, ImportItem['placements']>,
): ImportItem[] {
  return pendingRows(rows).map((row) => ({
    entry: row.entry,
    choice: row.choice,
    ...(row.existingId ? { existingId: row.existingId } : {}),
    placements: placements[entryFileKey(row.entry)],
  }))
}
