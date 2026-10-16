/**
 * The spreadsheet half of the export format: one row per word and per section,
 * quoted to RFC 4180 and prefixed with a UTF-8 BOM so Persian script survives
 * the trip into a spreadsheet. The columns are fixed by the format, so this
 * module reads the same wrapper the JSON export writes.
 */
import type { ExportEntry, ExportWrapper } from './exportFormat'
import type { StoredWord } from './schemas'

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/** Semicolon separated, which is what the original flat export expects. */
function semiCell(value: string): string {
  return /[";\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

const CSV_HEADER = [
  'lemma',
  'type',
  'article',
  'plural',
  'main_persian',
  'main_german_explanation',
  'example_1',
  'example_2',
  'section',
  'category',
]

function csvRow(entry: ExportEntry, section: string, category: string): string {
  const main = entry.meanings.find((m) => m.isMain) ?? entry.meanings[0]
  const cells = [
    entry.lemma,
    entry.type,
    entry.type === 'noun' ? (entry.details.article ?? '') : '',
    entry.type === 'noun' ? (entry.details.plural ?? '') : '',
    main?.persian ?? '',
    main?.germanExplanation ?? '',
    main?.examples[0]?.de ?? '',
    main?.examples[1]?.de ?? '',
    section,
    category,
  ]
  return cells.map((cell) => csvCell(String(cell))).join(',')
}

export function wrapperToCsv(wrapper: ExportWrapper): string {
  const rows: string[] = []
  for (const category of wrapper.categories) {
    for (const section of category.sections) {
      for (const entry of section.words) rows.push(csvRow(entry, section.name, category.name))
    }
  }
  for (const entry of wrapper.words) rows.push(csvRow(entry, '', ''))
  return `\uFEFF${[CSV_HEADER.join(','), ...rows].join('\r\n')}\r\n`
}

/** `wortschatz-backup-2026-10-01.json` / `wortschatz-words-2026-10-01.csv`. */
/**
 * The original flat spreadsheet, kept for `GET /api/backup/csv`: one row per
 * word, semicolon separated, no section columns.
 */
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
      .map((cell) => semiCell(String(cell)))
      .join(';')
  })
  return [header.join(';'), ...rows].join('\n')
}

export function exportFileName(kind: 'backup' | 'words', when: Date = new Date()): string {
  const day = when.toISOString().slice(0, 10)
  return kind === 'backup' ? `wortschatz-backup-${day}.json` : `wortschatz-words-${day}.csv`
}
