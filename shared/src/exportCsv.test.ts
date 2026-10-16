import { describe, expect, it } from 'vitest'
import { wordsToCsv } from './exportCsv'
import type { StoredWord } from './schemas'

function word(overrides: { notes?: string | null } = {}): StoredWord {
  return {
    id: 'w1',
    type: 'noun',
    lemma: 'Bahnhof',
    cefrLevel: 'A1',
    isImportant: false,
    knownStatus: 'unknown',
    notes: null,
    details: { article: 'der', plural: 'Bahnhöfe', genitive: null },
    meanings: [
      {
        persian: 'ایستگاه',
        germanExplanation: 'Wo Züge halten',
        persianNote: null,
        preposition: null,
        prepositionCase: null,
        isMain: true,
        similarWords: [],
        examples: [
          { german: 'Ich warte am Bahnhof.' },
          { german: 'Der Bahnhof ist nah.' },
        ],
      },
    ],
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    sectionIds: [],
    ...overrides,
  }
}

describe('wordsToCsv', () => {
  it('quotes semicolons and doubled quotes', () => {
    const csv = wordsToCsv([word({ notes: 'a;b "c"' })])
    expect(csv).toContain('"a;b ""c"""')
  })

  it('quotes a lone carriage return so the row cannot be split', () => {
    // Old-Mac line endings inside a cell break spreadsheet row parsing.
    const csv = wordsToCsv([word({ notes: 'first\rsecond' })])
    const row = csv.split('\n')[1]!
    expect(row).toContain('"first\rsecond"')
    expect(row.split(';').at(-1)).toBe('"first\rsecond"')
  })
})
