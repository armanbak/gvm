import { entryKey, type ExportEntry, type ImportChoice, type ImportItem } from '@wortschatz/shared'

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

/** Everything starts checked; a word the library already has starts on Skip. */
export function buildRows(entries: ExportEntry[], existing: ExistingKey[]): ReviewRow[] {
  const known = new Map(existing.map((row) => [row.key, row.id]))
  return entries.map((entry) => {
    const key = entryKey(entry)
    const existingId = known.get(key)
    return {
      key,
      entry,
      selected: true,
      choice: existingId ? 'skip' : 'add',
      ...(existingId ? { existingId } : {}),
    }
  })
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

export function patchEntry(rows: ReviewRow[], key: string, entry: ExportEntry): ReviewRow[] {
  return replace(rows, key, { entry })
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
    placements: placements[row.key],
  }))
}
