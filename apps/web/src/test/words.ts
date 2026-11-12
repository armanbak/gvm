import { exportEntrySchema, type ExportEntry, type StoredWord } from '@wortschatz/shared'

const STAMPS = { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }

/** `Word` is a discriminated union: spreading variants has to be asserted back. */
function merge(base: StoredWord, overrides: Partial<StoredWord>): StoredWord {
  return { ...base, ...overrides } as StoredWord
}

/** A complete noun: article, plural, one main meaning and two examples. */
export function nounWord(overrides: Partial<StoredWord> = {}, id = 'w1'): StoredWord {
  const base: StoredWord = {
    ...STAMPS,
    id,
    sectionIds: [],
    categoryIds: [],
    type: 'noun',
    lemma: 'Bahnhof',
    cefrLevel: 'A1',
    isImportant: false,
    knownStatus: 'unknown',
    notes: null,
    details: { article: 'der', plural: 'Bahnhöfe' },
    meanings: [
      {
        persian: 'ایستگاه قطار',
        germanExplanation: 'Der Ort, an dem Züge halten.',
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
  }
  return merge(base, overrides)
}

/** A verb with one preposition meaning and one without, for grouping/quiz tests. */
export function verbWord(overrides: Partial<StoredWord> = {}, id = 'w2'): StoredWord {
  const base: StoredWord = {
    ...STAMPS,
    id,
    sectionIds: [],
    categoryIds: [],
    type: 'verb',
    lemma: 'warten',
    cefrLevel: 'A2',
    isImportant: false,
    knownStatus: 'unknown',
    notes: null,
    details: {
      mainVerb: 'warten',
      praeteritum: 'wartete',
      partizipPerfekt: 'gewartet',
      auxiliary: 'haben',
      isReflexive: false,
      reflexiveCase: null,
      isSeparable: false,
    },
    meanings: [
      {
        persian: 'صبر کردن',
        germanExplanation: 'Sich geduldig auf etwas einstellen.',
        persianNote: null,
        preposition: 'auf',
        prepositionCase: 'akkusativ',
        isMain: true,
        similarWords: [],
        examples: [
          { german: 'Ich warte auf den Bus.' },
          { german: 'Sie wartet auf mich.' },
        ],
      },
      {
        persian: 'انتظار کشیدن',
        germanExplanation: 'Bei jemandem bleiben, bis er kommt.',
        persianNote: null,
        preposition: null,
        prepositionCase: null,
        isMain: false,
        similarWords: [],
        examples: [
          { german: 'Warte hier.' },
          { german: 'Ich warte schon lange.' },
        ],
      },
    ],
  }
  return merge(base, overrides)
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Overrides the entry the review screen sees; `details` may be only partly filled. */
type EntryOverrides = Omit<Partial<ExportEntry>, 'details'> & {
  details?: Partial<ExportEntry['details']>
}

/** An entry as the import review screen receives it: one main meaning, no placement. */
export function aiEntry(overrides: EntryOverrides = {}): ExportEntry {
  const base = {
    lemma: 'Bahnhof',
    type: 'noun',
    cefrLevel: 'A1',
    details: { article: 'der', plural: 'Bahnhöfe' },
    meanings: [
      {
        isMain: true,
        persian: 'ایستگاه',
        germanExplanation: 'Wo Züge halten.',
        examples: [
          { de: 'Ich warte am Bahnhof.' },
          { de: 'Der Bahnhof ist nah.' },
        ],
      },
    ],
    isImportant: false,
    knownStatus: 'unknown',
  }
  const { details, ...rest } = overrides
  return exportEntrySchema.parse({
    ...base,
    ...rest,
    details: { ...base.details, ...details },
  })
}
