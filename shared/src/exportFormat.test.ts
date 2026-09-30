import { describe, expect, it } from 'vitest'
import {
  countWrapperWords,
  entryKey,
  entryToWord,
  exportEntrySchema,
  exportFileName,
  exportQueryParams,
  exportWrapperSchema,
  parseImportInput,
  stripJsonFences,
  wordKey,
  wordToEntry,
  wrapperToCsv,
  type ExportEntry,
  type ExportWrapper,
  type StoredWord,
} from './index'

function noun(lemma: string, article: 'der' | 'die' | 'das' = 'der'): StoredWord {
  return {
    type: 'noun',
    lemma,
    cefrLevel: 'A1',
    isImportant: true,
    knownStatus: 'known',
    notes: 'seen on a platform',
    details: { article, plural: `${lemma}e`, genitive: null },
    meanings: [
      {
        persian: 'ایستگاه قطار',
        germanExplanation: 'Wo Züge halten und Menschen ein- und aussteigen.',
        persianNote: null,
        preposition: null,
        prepositionCase: null,
        isMain: true,
        examples: [
          { german: 'Ich warte am Bahnhof.', persian: 'من ایستگاه منتظرم.' },
          { german: 'Der Bahnhof ist nah.', persian: 'ایستگاه نزدیک است.' },
        ],
      },
    ],
    id: 'w1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    sectionIds: ['s1'],
  }
}

function wrapperOf(entry: ExportEntry): ExportWrapper {
  return exportWrapperSchema.parse({
    format: 'wortschatz-export',
    version: 1,
    exportedAt: '2026-01-02T00:00:00.000Z',
    scope: 'backup',
    categories: [
      { name: 'Travel', color: 'teal', sections: [{ name: 'Station', words: [entry] }] },
    ],
    words: [],
  })
}

describe('export entries', () => {
  it('round-trips a stored word through the export shape', () => {
    const original = noun('Bahnhof')
    const restored = entryToWord(wordToEntry(original))
    expect(restored).toEqual({
      lemma: original.lemma,
      type: original.type,
      cefrLevel: original.cefrLevel,
      isImportant: original.isImportant,
      knownStatus: original.knownStatus,
      notes: original.notes,
      details: original.details,
      meanings: original.meanings,
    })
  })

  it('writes an entry a model would have produced', () => {
    const entry = wordToEntry(noun('Bahnhof'))
    expect(entry).toMatchObject({
      lemma: 'Bahnhof',
      type: 'noun',
      needsReview: false,
      reviewNote: null,
      isImportant: true,
      knownStatus: 'known',
      details: { article: 'der', plural: 'Bahnhofe', mainVerb: null, register: null },
    })
    expect(entry.meanings[0]!.examples[0]).toEqual({
      de: 'Ich warte am Bahnhof.',
      fa: 'من ایستگاه منتظرم.',
    })
  })

  it('keys duplicates by type, lemma and, for nouns, the article', () => {
    expect(entryKey(wordToEntry(noun('Haus', 'das')))).toBe('noun|haus|das')
    expect(entryKey(wordToEntry(noun('Haus', 'der')))).toBe('noun|haus|der')
    expect(wordKey(noun('Haus', 'das'))).toBe('noun|haus|das')
    expect(entryKey({ type: 'verb', lemma: ' Gehen ', details: {} })).toBe('verb|gehen')
  })
})

describe('parseImportInput', () => {
  const answer = {
    words: [
      {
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
              { de: 'a', fa: 'ب' },
              { de: 'c', fa: 'د' },
            ],
          },
        ],
      },
    ],
  }

  it('accepts a fenced answer with prose around it', () => {
    const text = `Sure! Here you go:\n\`\`\`json\n${JSON.stringify(answer, null, 2)}\n\`\`\`\nEnjoy.`
    const result = parseImportInput(text)
    expect(result.ok).toBe(true)
    expect(result.data?.entries).toHaveLength(1)
    expect(result.data?.entries[0]).toMatchObject({
      lemma: 'Bahnhof',
      isImportant: false,
      knownStatus: 'unknown',
    })
  })

  it('reports invalid JSON with the line it broke on', () => {
    const broken = '{\n  "words": [\n    {\n      "lemma": "Bahnhof",\n    }\n  ]\n}'
    const result = parseImportInput(broken)
    expect(result.ok).toBe(false)
    expect(result.issues[0]?.path).toBe('json')
    expect(result.issues[0]?.line).toBe(5)
  })

  it('names the word and the field when a word fails validation', () => {
    const bad = { words: [answer.words[0], { ...answer.words[0], lemma: '' }] }
    const result = parseImportInput(JSON.stringify(bad))
    expect(result.ok).toBe(false)
    expect(result.issues[0]).toMatchObject({ word: 2, path: 'words.1.lemma' })
  })

  it('reads an export file and keeps every section a word lived in', () => {
    const entry = wordToEntry(noun('Bahnhof'))
    const wrapper = wrapperOf(entry)
    const twice = exportWrapperSchema.parse({
      ...wrapper,
      categories: [
        {
          name: 'Travel',
          color: 'teal',
          sections: [
            { name: 'Station', words: [entry] },
            { name: 'Verbs', words: [entry] },
          ],
        },
      ],
      words: [entry],
    })
    const result = parseImportInput(JSON.stringify(twice))
    expect(result.ok).toBe(true)
    expect(result.data?.entries).toHaveLength(1)
    expect(result.data?.placements['noun|bahnhof|der']).toEqual([
      { category: 'Travel', color: 'teal', section: 'Station' },
      { category: 'Travel', color: 'teal', section: 'Verbs' },
    ])
  })

  it('keeps a word with no section at all', () => {
    const entry = wordToEntry(noun('Bahnhof'))
    const result = parseImportInput(
      JSON.stringify({
        format: 'wortschatz-export',
        version: 1,
        exportedAt: '2026-01-01T00:00:00.000Z',
        scope: 'backup',
        categories: [],
        words: [entry],
      }),
    )
    expect(result.ok).toBe(true)
    expect(result.data?.entries).toHaveLength(1)
    expect(result.data?.placements['noun|bahnhof|der']).toEqual([])
  })
})

describe('stripJsonFences', () => {
  it('keeps only the object when a model adds commentary', () => {
    expect(stripJsonFences('noise { "a": 1 } trailing')).toBe('{ "a": 1 }')
    expect(stripJsonFences('```json\n{"a":1}\n```')).toBe('{"a":1}')
    expect(stripJsonFences('no json here')).toBe('no json here')
  })
})

describe('wrapperToCsv', () => {
  const entry: ExportEntry = {
    ...wordToEntry(noun('Bahnhof, Hauptbahnhof')),
    lemma: 'Bahnhof, Hauptbahnhof',
    meanings: [
      {
        ...wordToEntry(noun('Bahnhof')).meanings[0]!,
        persian: 'ایستگاهِ "بزرگ"',
        examples: [
          { de: 'Er sagt:\n"Los geht\'s."', fa: 'او می‌گوید: «بریم».' },
          { de: 'Zweite Zeile.', fa: 'خط دوم.' },
        ],
      },
    ],
  }

  it('quotes commas, quotes and line breaks and keeps Persian intact', () => {
    const csv = wrapperToCsv(wrapperOf(entry))
    expect(csv.startsWith('﻿')).toBe(true)
    const header = csv.slice(1).split('\r\n')[0]
    expect(header).toBe(
      'lemma,type,article,plural,main_persian,main_german_explanation,example_1,example_2,section,category',
    )
    const line = csv.slice(1).split('\r\n')[1]!
    expect(line).toContain('"Bahnhof, Hauptbahnhof"')
    expect(line).toContain('"ایستگاهِ ""بزرگ"""')
    expect(line).toContain('"Er sagt:\n""Los geht\'s."""')
    expect(line.endsWith(',Station,Travel')).toBe(true)
  })

  it('gives both downloads their dated file names', () => {
    const when = new Date('2026-10-01T12:00:00.000Z')
    expect(exportFileName('backup', when)).toBe('wortschatz-backup-2026-10-01.json')
    expect(exportFileName('words', when)).toBe('wortschatz-words-2026-10-01.csv')
  })
})

describe('exportQueryParams and countWrapperWords', () => {
  it('sends only the parameters the scope needs', () => {
    expect(exportQueryParams({ scope: 'library' })).toEqual({ scope: 'library' })
    expect(exportQueryParams({ scope: 'section', id: 'sec_1' })).toEqual({
      scope: 'section',
      id: 'sec_1',
    })
    expect(exportQueryParams({ scope: 'selection', ids: 'w_1,w_2' })).toEqual({
      scope: 'selection',
      ids: 'w_1,w_2',
    })
  })

  it('counts words filed anywhere, including the unfiled list', () => {
    const entry = exportEntrySchema.parse({
      type: 'noun',
      lemma: 'Bahnhof',
      details: { article: 'der', plural: 'die Bahnhöfe' },
      meanings: [
        {
          isMain: true,
          persian: 'یک واژه',
          germanExplanation: 'Ein Wort.',
          examples: [
            { de: 'Ein Satz.', fa: 'جمله‌ی یک' },
            { de: 'Noch einer.', fa: 'جمله‌ی دو' },
          ],
        },
      ],
      isImportant: false,
      knownStatus: 'unknown',
    })
    expect(
      countWrapperWords({
        format: 'wortschatz-export',
        version: 1,
        exportedAt: '2026-10-01T12:00:00.000Z',
        scope: 'backup',
        categories: [
          { name: 'Travel', color: 'teal', sections: [{ name: 'Airport', words: [entry] }] },
        ],
        words: [entry, entry],
      }),
    ).toBe(3)
  })
})
