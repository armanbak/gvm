import { describe, expect, it } from 'vitest'
import {
  entryFileKey,
  entryKey,
  entryToWord,
  exportFileName,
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
    details: { article, plural: `${lemma}e` },
    meanings: [
      {
        persian: 'ایستگاه قطار',
        germanExplanation: 'Wo Züge halten und Menschen ein- und aussteigen.',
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
    })
  })

  it('keys duplicates by type, lemma and, for nouns, the article', () => {
    expect(entryKey(wordToEntry(noun('Haus', 'das')))).toBe('noun|haus|das')
    expect(entryKey(wordToEntry(noun('Haus', 'der')))).toBe('noun|haus|der')
    expect(wordKey(noun('Haus', 'das'))).toBe('noun|haus|das')
    expect(entryKey({ type: 'verb', lemma: ' Gehen ', details: {} })).toBe('verb|gehen')
  })

  it('keys an AI noun with a leading article like the stored word', () => {
    // The model often answers "die Frau"; saving strips the article, so the
    // duplicate key must strip it too or the library gets a second "Frau".
    expect(entryKey({ type: 'noun', lemma: 'die Frau', details: { article: 'die' } })).toBe(
      'noun|frau|die',
    )
    expect(entryKey({ type: 'noun', lemma: 'Frau', details: { article: 'die' } })).toBe(
      'noun|frau|die',
    )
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
            similarWords: [],
            examples: [
              { de: 'a' },
              { de: 'c' },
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

  it('keeps the good words and reports the broken one', () => {
    const bad = { words: [answer.words[0], { ...answer.words[0], lemma: '' }] }
    const result = parseImportInput(JSON.stringify(bad))
    expect(result.ok).toBe(true)
    expect(result.data?.entries).toHaveLength(1)
    expect(result.data?.entries[0]).toMatchObject({ lemma: 'Bahnhof' })
    expect(result.issues[0]).toMatchObject({ word: 2, path: 'words.1.lemma' })
  })

  it('fails when every word is broken', () => {
    const bad = { words: [{ ...answer.words[0], lemma: '' }] }
    const result = parseImportInput(JSON.stringify(bad))
    expect(result.ok).toBe(false)
    expect(result.data).toBeUndefined()
    expect(result.issues[0]).toMatchObject({ word: 1 })
  })

  it('says plainly when the answer was cut off', () => {
    const cut = '{"words": [{"lemma": "Bahnhof",'
    const result = parseImportInput(cut)
    expect(result.ok).toBe(false)
    expect(result.issues.map((issue) => issue.message).join('\n')).toContain('cut off')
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
    expect(result.data?.placements[entryFileKey(entry)]).toEqual([
      { category: 'Travel', color: 'teal', section: 'Station' },
      { category: 'Travel', color: 'teal', section: 'Verbs' },
    ])
  })

  it('keeps placements whose names contain a pipe', () => {
    // "A|B"/"C" and "A"/"B|C" are different placements; a "|" key merged them.
    const entry = wordToEntry(noun('Bahnhof'))
    const wrapper = exportWrapperSchema.parse({
      format: 'wortschatz-export',
      version: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      scope: 'backup',
      categories: [
        { name: 'A|B', color: 'teal', sections: [{ name: 'C', words: [entry] }] },
        { name: 'A', color: 'teal', sections: [{ name: 'B|C', words: [entry] }] },
      ],
      words: [],
    })
    const result = parseImportInput(JSON.stringify(wrapper))
    expect(result.ok).toBe(true)
    expect(result.data?.placements[entryFileKey(entry)]).toEqual([
      { category: 'A|B', color: 'teal', section: 'C' },
      { category: 'A', color: 'teal', section: 'B|C' },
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
    expect(result.data?.placements[entryFileKey(entry)]).toEqual([])
  })

  it('keeps two words with identical content apart when the file has ids', () => {
    // Even a pair the reader added twice must survive: only the stored id can
    // tell these two rows apart, and a restore must not fold them into one.
    const first = wordToEntry({ ...noun('Bank'), id: 'w1' })
    const second = wordToEntry({ ...noun('Bank'), id: 'w2' })
    const wrapper = wrapperOf(first)
    const two = exportWrapperSchema.parse({
      ...wrapper,
      categories: [
        { name: 'Travel', color: 'teal', sections: [{ name: 'Station', words: [first, second] }] },
      ],
    })

    const result = parseImportInput(JSON.stringify(two))
    expect(result.ok).toBe(true)
    expect(result.data?.entries).toHaveLength(2)
  })

  it('falls back to the entry content when an older file has no ids', () => {
    const first = { ...wordToEntry(noun('Bank')), id: undefined }
    const second = {
      ...wordToEntry(noun('Bank')),
      id: undefined,
      meanings: [{ ...wordToEntry(noun('Bank')).meanings[0]!, persian: 'نیمکت' }],
    }
    const wrapper = wrapperOf(first)
    const two = exportWrapperSchema.parse({
      ...wrapper,
      categories: [
        { name: 'Travel', color: 'teal', sections: [{ name: 'Station', words: [first, second] }] },
      ],
    })

    const result = parseImportInput(JSON.stringify(two))
    expect(result.ok).toBe(true)
    expect(result.data?.entries).toHaveLength(2)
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
          { de: 'Er sagt:\n"Los geht\'s."' },
          { de: 'Zweite Zeile.' },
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
