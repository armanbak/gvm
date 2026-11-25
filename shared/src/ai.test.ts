import { describe, expect, it } from 'vitest'
import {
  aiResponseSchema,
  aiResponseSchemaFor,
  aiWordSchema,
  aiWordSchemaFlexible,
  aiWordSchemaFor,
  aiWordToWord,
  findMissingWords,
  geminiResponseSchema,
  geminiSchemaFrom,
  normalizeGermanLemma,
  persianBatchFormHintsResponseSchema,
  persianBatchResponseSchema,
  persianOnlyFormHintsResponseSchema,
  persianOnlyResponseSchema,
  type AiWord,
} from './ai'

/** Every node of the JSON Schema handed to Gemini's `responseSchema`. */
function visit(node: unknown, onNode: (record: Record<string, unknown>) => void): void {
  if (Array.isArray(node)) {
    node.forEach((entry) => visit(entry, onNode))
    return
  }
  if (node === null || typeof node !== 'object') return
  const record = node as Record<string, unknown>
  onNode(record)
  Object.values(record).forEach((value) => visit(value, onNode))
}

describe('geminiResponseSchema', () => {
  it('emits no anyOf and no null type (Gemini answers 400 INVALID_ARGUMENT)', () => {
    const schema = geminiResponseSchema()
    visit(schema, (record) => {
      expect(record).not.toHaveProperty('anyOf')
      expect(record).not.toHaveProperty('$ref')
      expect(record).not.toHaveProperty('$defs')
      expect(record).not.toHaveProperty('additionalProperties')
      expect(record).not.toHaveProperty('default')
      // Nested array counts (words → meanings → examples) are rejected too.
      expect(record).not.toHaveProperty('minItems')
      expect(record).not.toHaveProperty('maxItems')
      if (typeof record['type'] === 'string') expect(record['type']).not.toBe('null')
      if (Array.isArray(record['type'])) {
        expect(record['type'] as string[]).not.toContain('null')
      }
    })
  })

  it('marks every nullable field with nullable: true instead', () => {
    const schema = geminiResponseSchema() as {
      properties: { words: { items: { properties: Record<string, unknown> } } }
    }
    const word = schema.properties.words.items.properties
    expect(word['cefrLevel']).toMatchObject({ type: 'string', nullable: true })
    const details = (word['details'] as { properties: Record<string, unknown> }).properties
    expect(details['article']).toMatchObject({
      type: 'string',
      enum: ['der', 'die', 'das'],
      nullable: true,
    })
    expect(details['plural']).toMatchObject({ type: 'string', nullable: true })
  })

  it('still describes the same answer the worker validates', () => {
    const schema = geminiResponseSchema()
    expect(schema).toMatchObject({ type: 'object', required: ['words'] })
    // The schema is a convenience; the Zod parse is the guarantee.
    expect(aiResponseSchema.safeParse({ words: [] }).success).toBe(true)
  })
})

describe('instant Persian form fields', () => {
  it('defaults lemma and formNote to null when the model omits them', () => {
    expect(persianOnlyResponseSchema.parse({ persian: 'شروع کردن', persianNote: null })).toEqual({
      persian: 'شروع کردن',
      persianNote: null,
      lemma: null,
      formNote: null,
    })
    expect(
      persianBatchResponseSchema.parse({
        items: [{ selection: 'anfangen', level: 'A2', persian: 'شروع کردن', persianNote: null }],
      }).items[0],
    ).toMatchObject({ lemma: null, formNote: null })
  })

  it('keeps the optional base form and particle note when present', () => {
    const item = {
      selection: 'anfangen',
      level: 'A2',
      persian: 'شروع کردن',
      persianNote: null,
      lemma: 'anfangen',
      formNote: 'فعل جداشدنی: fange … an',
    }
    expect(persianBatchResponseSchema.parse({ items: [item] }).items[0]).toMatchObject({
      lemma: 'anfangen',
      formNote: 'فعل جداشدنی: fange … an',
    })
    expect(
      persianOnlyResponseSchema.parse({
        persian: 'شروع کردن',
        persianNote: null,
        lemma: 'anfangen',
        formNote: 'فعل جداشدنی',
      }),
    ).toMatchObject({ lemma: 'anfangen', formNote: 'فعل جداشدنی' })
  })

  it('forces the hinted Gemini schema to require lemma and formNote', () => {
    // Gemini only enforces `required`; optional fields were silently dropped.
    expect(geminiSchemaFrom(persianOnlyFormHintsResponseSchema)).toMatchObject({
      required: expect.arrayContaining(['lemma', 'formNote']),
    })
    const batch = geminiSchemaFrom(persianBatchFormHintsResponseSchema) as {
      properties?: { items?: { items?: { required?: string[] } } }
    }
    expect(batch.properties?.items?.items?.required).toEqual(
      expect.arrayContaining(['lemma', 'formNote']),
    )
    // The plain schema keeps the old answer shape.
    expect(geminiSchemaFrom(persianOnlyResponseSchema)).toMatchObject({
      required: ['persian'],
    })
  })
})

describe('flexible validation', () => {
  const meaning = {
    isMain: true,
    persian: 'تست',
    persianNote: null,
    germanExplanation: 'Ein Testwort.',
    preposition: null,
    prepositionCase: null,
    similarWords: [],
    examples: [{ de: 'Das ist ein Test.' }, { de: 'Noch ein Test.' }],
  }
  const adjective = {
    lemma: 'betrieblich',
    type: 'adjective',
    cefrLevel: null,
    details: {
      article: null,
      plural: null,
      mainVerb: null,
      comparative: null,
      superlative: null,
      opposite: null,
      register: null,
    },
    meanings: [meaning],
    contextMeaning: null,
    contextNote: null,
    needsReview: false,
    reviewNote: null,
  }
  const pluralLessNoun = {
    lemma: 'Wasser',
    type: 'noun',
    cefrLevel: null,
    details: { article: 'das', plural: null },
    meanings: [meaning],
    contextMeaning: null,
    contextNote: null,
    needsReview: false,
    reviewNote: null,
  }

  it('rejects empty grades and plurals in strict mode', () => {
    expect(aiWordSchema.safeParse(adjective).success).toBe(false)
    expect(aiWordSchema.safeParse(pluralLessNoun).success).toBe(false)
    expect(aiResponseSchemaFor(false).safeParse({ words: [adjective] }).success).toBe(false)
  })

  it('accepts empty grades and plurals in flexible mode', () => {
    expect(aiWordSchemaFlexible.safeParse(adjective).success).toBe(true)
    expect(aiWordSchemaFlexible.safeParse(pluralLessNoun).success).toBe(true)
    expect(aiResponseSchemaFor(true).safeParse({ words: [adjective] }).success).toBe(true)
  })

  it('still requires articles, verb forms, register and meanings when flexible', () => {
    const noArticle = { ...pluralLessNoun, details: { article: null, plural: null } }
    expect(aiWordSchemaFlexible.safeParse(noArticle).success).toBe(false)
    const noRegister = { ...adjective, type: 'phrase', details: {} }
    expect(aiWordSchemaFlexible.safeParse(noRegister).success).toBe(false)
    const noExamples = { ...adjective, meanings: [{ ...meaning, examples: [{ de: 'Eins.' }] }] }
    expect(aiWordSchemaFlexible.safeParse(noExamples).success).toBe(false)
  })

  it('picks the schema by flag', () => {
    expect(aiWordSchemaFor(true)).toBe(aiWordSchemaFlexible)
    expect(aiWordSchemaFor(false)).toBe(aiWordSchema)
  })

  it('rejects a preposition without its case in the AI answer', () => {
    // Without this the answer passes validation, then `aiWordToWord` throws
    // while saving — the word can never be stored.
    const halfPaired = { ...pluralLessNoun, meanings: [{ ...meaning, preposition: 'auf' }] }
    expect(aiWordSchema.safeParse(halfPaired).success).toBe(false)
    expect(aiWordSchemaFlexible.safeParse(halfPaired).success).toBe(false)
    const paired = {
      ...pluralLessNoun,
      meanings: [{ ...meaning, preposition: 'auf', prepositionCase: 'dativ' }],
    }
    expect(aiWordSchemaFlexible.safeParse(paired).success).toBe(true)
  })
})

describe('aiWordToWord blank details', () => {
  const meaning = {
    isMain: true,
    persian: 'تست',
    persianNote: null,
    germanExplanation: 'Ein Testwort.',
    preposition: null,
    prepositionCase: null,
    similarWords: [],
    examples: [{ de: 'Das ist ein Test.' }, { de: 'Noch ein Test.' }],
  }
  const paddedVerb: AiWord = {
    lemma: 'laufen',
    type: 'verb',
    cefrLevel: null,
    details: {
      article: null,
      plural: null,
      mainVerb: 'laufen',
      praeteritum: '  ',
      partizipPerfekt: '\n',
      auxiliary: 'sein',
      isReflexive: false,
      reflexiveCase: null,
      isSeparable: false,
      comparative: null,
      superlative: null,
      opposite: null,
      register: null,
      usageNote: null,
    },
    meanings: [meaning],
    contextMeaning: null,
    contextNote: null,
    needsReview: false,
    reviewNote: null,
  }

  it('converts whitespace-only forms to a visible placeholder instead of failing', () => {
    // The worker accepts these (only null/'' count as missing), so they must
    // survive the conversion too — otherwise the card shows but never saves.
    expect(aiWordSchema.safeParse(paddedVerb).success).toBe(true)
    const word = aiWordToWord(paddedVerb)
    expect(word.type).toBe('verb')
    if (word.type === 'verb') {
      expect(word.details.praeteritum).toBe('-')
      expect(word.details.partizipPerfekt).toBe('-')
      expect(word.details.auxiliary).toBe('sein')
    }
  })

  it('converts a blank noun plural to the dash placeholder', () => {
    const noun: AiWord = {
      lemma: 'Wasser',
      type: 'noun',
      cefrLevel: null,
      details: {
        article: 'das',
        plural: ' ',
        mainVerb: null,
        praeteritum: null,
        partizipPerfekt: null,
        auxiliary: null,
        isReflexive: null,
        reflexiveCase: null,
        isSeparable: null,
        comparative: null,
        superlative: null,
        opposite: null,
        register: null,
        usageNote: null,
      },
      meanings: [meaning],
      contextMeaning: null,
      contextNote: null,
      needsReview: false,
      reviewNote: null,
    }
    expect(aiWordSchema.safeParse(noun).success).toBe(true)
    const word = aiWordToWord(noun)
    expect(word.type).toBe('noun')
    if (word.type === 'noun') {
      expect(word.details.plural).toBe('-')
    }
  })

  it('keeps proper forms untouched', () => {
    const verb: AiWord = {
      lemma: 'gehen',
      type: 'verb',
      cefrLevel: null,
      details: {
        article: null,
        plural: null,
        mainVerb: 'gehen',
        praeteritum: 'ging',
        partizipPerfekt: 'gegangen',
        auxiliary: 'sein',
        isReflexive: false,
        reflexiveCase: null,
        isSeparable: false,
        comparative: null,
        superlative: null,
        opposite: null,
        register: null,
        usageNote: null,
      },
      meanings: [meaning],
      contextMeaning: null,
      contextNote: null,
      needsReview: false,
      reviewNote: null,
    }
    const word = aiWordToWord(verb)
    expect(word.type).toBe('verb')
    if (word.type === 'verb') {
      expect(word.details.praeteritum).toBe('ging')
      expect(word.details.partizipPerfekt).toBe('gegangen')
    }
  })

  it('forwards similar words into the stored meaning', () => {
    const withSimilar: AiWord = {
      lemma: 'sich ärgern',
      type: 'verb',
      cefrLevel: 'A2',
      details: {
        article: null,
        plural: null,
        mainVerb: 'ärgern',
        praeteritum: 'ärgerte sich',
        partizipPerfekt: 'geärgert',
        auxiliary: 'haben',
        isReflexive: true,
        reflexiveCase: 'akkusativ',
        isSeparable: false,
        comparative: null,
        superlative: null,
        opposite: null,
        register: null,
        usageNote: null,
      },
      meanings: [
        {
          ...meaning,
          similarWords: [{ word: 'sich aufregen', differenceFa: 'شدیدتر است.' }],
        },
      ],
      contextMeaning: null,
      contextNote: null,
      needsReview: false,
      reviewNote: null,
    }
    expect(aiWordSchema.safeParse(withSimilar).success).toBe(true)
    const word = aiWordToWord(withSimilar)
    expect(word.meanings[0]?.similarWords).toEqual([
      { word: 'sich aufregen', differenceFa: 'شدیدتر است.' },
    ])
  })
})

describe('findMissingWords', () => {
  it('matches case-insensitively with collapsed whitespace', () => {
    expect(findMissingWords(['Bahnhof'], ['bahnhof'])).toEqual([])
    expect(findMissingWords(['sich  beeilen'], ['Sich beeilen'])).toEqual([])
  })

  it('ignores a leading article and surrounding quotes', () => {
    expect(normalizeGermanLemma('"Der Bahnhof"')).toBe('bahnhof')
    expect(findMissingWords(['Bahnhof'], ['der Bahnhof'])).toEqual([])
  })

  it('tolerates sich both ways', () => {
    expect(findMissingWords(['sich beeilen'], ['beeilen'])).toEqual([])
    expect(findMissingWords(['beeilen'], ['sich beeilen'])).toEqual([])
  })

  it('treats a full-size renamed answer as delivered, not missed', () => {
    // Infinitive conversion / spelling correction: 10 back for 10 asked.
    expect(findMissingWords(['geht', 'Haus'], ['gehen', 'Haus'])).toEqual([])
  })

  it('reports a true shortfall explicitly', () => {
    expect(findMissingWords(['Haus', 'Baum', 'Tisch'], ['Haus'])).toEqual(['Baum', 'Tisch'])
  })

  it('is count-aware for duplicate requests', () => {
    expect(findMissingWords(['Haus', 'Haus'], ['Haus'])).toEqual(['Haus'])
    expect(findMissingWords(['Haus', 'Haus'], ['Haus', 'Haus'])).toEqual([])
  })

  it('folds ß to ss so STRASSE reconciles with Straße', () => {
    expect(normalizeGermanLemma('Straße')).toBe('strasse')
    expect(findMissingWords(['Straße', 'gehen'], ['STRASSE'])).toEqual(['gehen'])
  })
})
