import { describe, expect, it } from 'vitest'
import { aiWordSchemaFlexible, type AiWord } from '@wortschatz/shared'
import { contextMeaningFor, contextNoteFor } from './contextMeaning'

function word(
  contextMeaning: string | null,
  contextNote: string | null = null,
  generalPersian = 'بانک',
): AiWord {
  return aiWordSchemaFlexible.parse({
    lemma: 'Bank',
    type: 'noun',
    details: { article: 'die', plural: 'Bänke' },
    meanings: [
      {
        isMain: true,
        persian: generalPersian,
        persianNote: null,
        germanExplanation: 'Ein Geldinstitut.',
        preposition: null,
        prepositionCase: null,
        similarWords: [],
        examples: [{ de: 'Die Bank öffnet um neun.' }, { de: 'Er arbeitet bei einer Bank.' }],
      },
    ],
    contextMeaning,
    contextNote,
    needsReview: false,
    reviewNote: null,
  })
}

describe('sentence-specific meaning', () => {
  it('shows a context meaning when it differs from the general one', () => {
    expect(contextMeaningFor(word('نیمکت'))).toBe('نیمکت')
  })

  it('suppresses a context meaning that repeats the general one', () => {
    expect(contextMeaningFor(word('بانک'))).toBeNull()
    expect(contextMeaningFor(word(' بانک '))).toBeNull()
    // Persian spacing and the decorative ZWNJ do not create a duplicate card.
    expect(contextMeaningFor(word('می‌روم', null, 'می روم'))).toBeNull()
    expect(contextMeaningFor(word('می روم', null, 'می‌روم'))).toBeNull()
  })

  it('writes the sentence and nuance into the saved note only when distinct', () => {
    expect(contextNoteFor(word('نیمکت', 'مقعد پارک'), 'Die Bank ist aus Holz.')).toBe(
      'In this sentence: “Die Bank ist aus Holz.” — نیمکت\nمقعد پارک',
    )
    expect(contextNoteFor(word('بانک'), 'Ich gehe zur Bank.')).toBeNull()
    expect(contextNoteFor(word('نیمکت'), '   ')).toBeNull()
  })
})
