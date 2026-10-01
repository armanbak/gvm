import { describe, expect, it } from 'vitest'
import type { z } from 'zod'
import {
  categorySchema,
  createUserSchema,
  exampleSchema,
  meaningSchema,
  wordSchema,
} from './schemas'
import { paginationSchema, sectionWordsActionSchema } from './requests'

function example(german = 'Ein Satz mit dem Wort.') {
  return { german, persian: 'جمله‌ای با این واژه' }
}

function meaning(overrides: Partial<z.input<typeof meaningSchema>> = {}) {
  return {
    persian: 'معنی اصلی',
    germanExplanation: 'Die Grundbedeutung des Wortes.',
    persianNote: null,
    preposition: null,
    prepositionCase: null,
    isMain: true,
    examples: [example('Ich benutze das Wort im Satz.'), example('Noch ein Beispiel im Satz.')],
    ...overrides,
  }
}

function noun(overrides: Record<string, unknown> = {}) {
  return {
    type: 'noun',
    lemma: 'der Bahnhof',
    cefrLevel: 'A1',
    isImportant: false,
    knownStatus: 'unknown',
    notes: null,
    details: { article: 'der', plural: 'die Bahnhöfe', genitive: 'des Bahnhofs' },
    meanings: [meaning()],
    ...overrides,
  }
}

describe('wordSchema', () => {
  it('accepts a well-formed noun', () => {
    expect(wordSchema.safeParse(noun()).success).toBe(true)
  })

  it('trims the lemma and drops the article it does not need', () => {
    const parsed = wordSchema.parse(noun({ lemma: '  der Hund  ' }))
    expect(parsed.lemma).toBe('Hund')
  })

  it('rejects an empty lemma', () => {
    expect(wordSchema.safeParse(noun({ lemma: '   ' })).success).toBe(false)
  })

  it('rejects a lemma longer than 120 characters', () => {
    expect(wordSchema.safeParse(noun({ lemma: 'a'.repeat(121) })).success).toBe(false)
  })

  it('rejects unknown CEFR levels', () => {
    expect(wordSchema.safeParse(noun({ cefrLevel: 'A3' })).success).toBe(false)
  })

  it('rejects a noun with a verb-shaped details object', () => {
    const bad = noun({
      details: {
        mainVerb: 'gehen',
        praeteritum: 'ging',
        partizipPerfekt: 'gegangen',
        auxiliary: 'sein',
        isReflexive: false,
        reflexiveCase: null,
        isSeparable: false,
      },
    })
    expect(wordSchema.safeParse(bad).success).toBe(false)
  })

  it('requires exactly one main meaning', () => {
    expect(wordSchema.safeParse(noun({ meanings: [meaning({ isMain: false })] })).success).toBe(
      false,
    )
    expect(
      wordSchema.safeParse(noun({ meanings: [meaning(), meaning({ isMain: true })] })).success,
    ).toBe(false)
    expect(
      wordSchema.safeParse(noun({ meanings: [meaning(), meaning({ isMain: false })] })).success,
    ).toBe(true)
  })

  it('rejects a meaning with fewer than two examples', () => {
    expect(
      wordSchema.safeParse(noun({ meanings: [meaning({ examples: [example()] })] })).success,
    ).toBe(false)
  })

  it('rejects more than six meanings', () => {
    const meanings = Array.from({ length: 7 }, (_, i) => meaning({ isMain: i === 0 }))
    expect(wordSchema.safeParse(noun({ meanings })).success).toBe(false)
  })

  it('accepts every supported word type', () => {
    expect(
      wordSchema.safeParse(
        noun({
          type: 'verb',
          details: {
            mainVerb: 'gehen',
            praeteritum: 'ging',
            partizipPerfekt: 'gegangen',
            auxiliary: 'sein',
            isReflexive: false,
            reflexiveCase: null,
            isSeparable: true,
          },
        }),
      ).success,
    ).toBe(true)
    expect(
      wordSchema.safeParse(
        noun({
          type: 'adjective',
          details: { comparative: 'schneller', superlative: 'am schnellsten', opposite: 'langsam' },
        }),
      ).success,
    ).toBe(true)
    expect(
      wordSchema.safeParse(
        noun({ type: 'phrase', details: { register: 'informal', usageNote: null } }),
      ).success,
    ).toBe(true)
    expect(
      wordSchema.safeParse(
        noun({ type: 'adverb', details: { register: 'formal', usageNote: 'Etwas formell.' } }),
      ).success,
    ).toBe(true)
    expect(
      wordSchema.safeParse(
        noun({ type: 'other', details: { register: 'neutral', usageNote: null } }),
      ).success,
    ).toBe(true)
  })
})

describe('meaningSchema', () => {
  it('pairs a preposition with a case', () => {
    const missingCase = meaning({ preposition: 'auf' })
    expect(meaningSchema.safeParse(missingCase).success).toBe(false)

    const withoutPreposition = meaning({ preposition: null, prepositionCase: 'dativ' })
    expect(meaningSchema.safeParse(withoutPreposition).success).toBe(false)

    expect(
      meaningSchema.safeParse(meaning({ preposition: 'auf', prepositionCase: 'dativ' })).success,
    ).toBe(true)
  })

  it('rejects an unknown preposition case', () => {
    expect(
      meaningSchema.safeParse(meaning({ preposition: 'auf', prepositionCase: 'genitive' as never }))
        .success,
    ).toBe(false)
  })
})

describe('exampleSchema', () => {
  it('rejects an example longer than 300 characters', () => {
    expect(exampleSchema.safeParse({ german: 'a'.repeat(301), persian: 'کوتاه' }).success).toBe(
      false,
    )
  })

  it('rejects an empty Persian translation', () => {
    expect(exampleSchema.safeParse({ german: 'Ein Satz.', persian: '  ' }).success).toBe(false)
  })
})

describe('user schemas', () => {
  it('requires a name between 2 and 30 characters', () => {
    expect(createUserSchema.safeParse({ name: 'A' }).success).toBe(false)
    expect(createUserSchema.safeParse({ name: 'Arman' }).success).toBe(true)
    expect(createUserSchema.safeParse({ name: 'a'.repeat(31) }).success).toBe(false)
  })

  it('trims the submitted name', () => {
    expect(createUserSchema.parse({ name: '  Sahar ' }).name).toBe('Sahar')
  })
})

describe('categorySchema', () => {
  it('accepts only the ten category colour keys', () => {
    expect(
      categorySchema.safeParse({ id: 'c1', name: 'Reise', color: 'slate', sortOrder: 0 }).success,
    ).toBe(true)
    expect(
      categorySchema.safeParse({ id: 'c1', name: 'Reise', color: 'neon', sortOrder: 0 }).success,
    ).toBe(false)
  })

  it('requires a non-negative integer sort order', () => {
    expect(
      categorySchema.safeParse({ id: 'c1', name: 'Reise', color: 'slate', sortOrder: 1.5 }).success,
    ).toBe(false)
  })
})

describe('action schemas', () => {
  it('rejects an empty word selection', () => {
    expect(sectionWordsActionSchema.safeParse({ action: 'move', wordIds: [] }).success).toBe(false)
  })

  it('rejects unknown actions', () => {
    expect(sectionWordsActionSchema.safeParse({ action: 'steal', wordIds: ['w1'] }).success).toBe(
      false,
    )
  })
})

describe('paginationSchema', () => {
  it('defaults the limit and caps it at 200', () => {
    expect(paginationSchema.parse({}).limit).toBe(50)
    expect(paginationSchema.safeParse({ limit: 201 }).success).toBe(false)
  })
})
