import { describe, expect, it } from 'vitest'
import { wordSchema, type Word } from '@wortschatz/shared'
import { changeType, isDirty, newDraft, newMeaning, validate } from './editorState'

function validWord(): Word {
  return {
    type: 'noun',
    lemma: 'Bahnhof',
    cefrLevel: 'A1',
    isImportant: false,
    knownStatus: 'unknown',
    notes: null,
    details: { article: 'der', plural: 'Bahnhöfe', genitive: null },
    meanings: [
      {
        persian: 'ایستگاه قطار',
        germanExplanation: 'Wo Züge halten',
        persianNote: null,
        preposition: null,
        prepositionCase: null,
        isMain: true,
        examples: [
          { german: 'Ich warte am Bahnhof.', persian: 'من در ایستگاه صبر می‌کنم.' },
          { german: 'Der Bahnhof ist nah.', persian: 'ایستگاه نزدیک است.' },
        ],
      },
    ],
  }
}

describe('newDraft', () => {
  it('produces a shaped but intentionally invalid word', () => {
    const draft = newDraft()
    expect(wordSchema.safeParse(draft).success).toBe(false)
    expect(validate(draft).lemma).toBeDefined()
    expect(draft.meanings).toHaveLength(1)
  })
})

describe('validate', () => {
  it('returns no errors for a complete word', () => {
    expect(validate(validWord())).toEqual({})
  })

  it('keys errors by the issue path so fields can find their own message', () => {
    const broken = validWord()
    broken.meanings[0]!.examples = [{ german: '', persian: '' }]
    const errors = validate(broken)
    expect(errors['meanings.0.examples']).toBeDefined()
  })

  it('requires exactly one main meaning', () => {
    const broken = validWord()
    broken.meanings[0]!.isMain = false
    expect(validate(broken).meanings).toBeDefined()
  })
})

describe('changeType', () => {
  it('swaps in details the new type accepts', () => {
    const verb = changeType(validWord(), 'verb')
    expect(verb.type).toBe('verb')
    expect(validate(verb).lemma).toBeUndefined()
    expect(verb.details).toMatchObject({ auxiliary: 'haben' })
    expect(verb.meanings).toHaveLength(1)
  })

  it('keeps the identity fields when the type changes', () => {
    const changed = changeType({ ...validWord(), lemma: 'gehen', isImportant: true }, 'adjective')
    expect(changed.lemma).toBe('gehen')
    expect(changed.isImportant).toBe(true)
    expect(changed.details).toEqual({ comparative: null, superlative: null, opposite: null })
  })
})

describe('isDirty', () => {
  it('detects the first edit and clears once saved', () => {
    const word = validWord()
    expect(isDirty(word, null)).toBe(true)
    expect(isDirty(word, word)).toBe(false)
    expect(isDirty({ ...word, lemma: 'Bahnhöfe' }, word)).toBe(true)
  })
})

describe('newMeaning', () => {
  it('can be added as a secondary meaning', () => {
    expect(newMeaning(false).isMain).toBe(false)
    expect(newMeaning().isMain).toBe(true)
  })
})
