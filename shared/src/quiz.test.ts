import { describe, expect, it } from 'vitest'
import {
  buildVerbPrepQuestions,
  verbPrepOptionPool,
  verbGroupKey,
  verbPrepSources,
  type VerbPrepSource,
} from './quiz'
import { verb } from './schemas.fixtures'
import type { StoredWord } from './schemas'

function stored(overrides: Record<string, unknown> = {}): StoredWord {
  return {
    ...verb(),
    id: 'w1',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    sectionIds: [],
    ...overrides,
  } as StoredWord
}

describe('verbGroupKey', () => {
  it('derives the stem when the stored main verb just repeats the lemma', () => {
    expect(verbGroupKey('abgeben', 'abgeben', true)).toBe('geben')
    expect(verbGroupKey('angeben', 'angeben', true)).toBe('geben')
    expect(verbGroupKey('aufgeben', 'aufgeben', true)).toBe('geben')
    expect(verbGroupKey('ausmachen', 'ausmachen', true)).toBe('machen')
    expect(verbGroupKey('zumachen', 'zumachen', true)).toBe('machen')
    expect(verbGroupKey('einkaufen', '', true)).toBe('kaufen')
  })

  it('trusts a stored main verb that differs from the lemma', () => {
    expect(verbGroupKey('abgeben', 'geben', true)).toBe('geben')
    expect(verbGroupKey('besprechen', 'sprechen', false)).toBe('sprechen')
  })

  it('never strips an inseparable verb down to a false stem', () => {
    expect(verbGroupKey('verstehen', 'verstehen', false)).toBe('verstehen')
    expect(verbGroupKey('besprechen', 'besprechen', false)).toBe('besprechen')
    expect(verbGroupKey('gehen', 'gehen', false)).toBe('gehen')
  })

  it('prefers the longest prefix and keeps sane remainders', () => {
    expect(verbGroupKey('herausgeben', 'herausgeben', true)).toBe('geben')
    expect(verbGroupKey('zusammenfassen', 'zusammenfassen', true)).toBe('fassen')
  })
})

describe('verbPrepSources', () => {
  it('carries the main verb and the visible meaning fields', () => {
    const [source] = verbPrepSources([
      stored({
        id: 'w1',
        lemma: 'abwarten',
        details: { mainVerb: 'warten' },
        meanings: [
          {
            persian: 'صبر کردن',
            germanExplanation: 'Sich geduldig auf etwas einstellen.',
            persianNote: null,
            preposition: 'auf',
            prepositionCase: 'akkusativ',
            isMain: true,
            examples: [{ german: 'Ich warte auf den Bus.' }, { german: 'Sie wartet auf mich.' }],
          },
        ],
      }),
    ])
    expect(source).toMatchObject({
      wordId: 'w1',
      lemma: 'abwarten',
      mainVerb: 'warten',
      persian: 'صبر کردن',
      germanExplanation: 'Sich geduldig auf etwas einstellen.',
      preposition: 'auf',
      prepositionCase: 'akkusativ',
    })
  })

  it('skips meanings without a fixed preposition', () => {
    expect(
      verbPrepSources([
        stored({
          meanings: [
            {
              persian: 'انتظار کشیدن',
              germanExplanation: 'Bei jemandem bleiben.',
              persianNote: null,
              preposition: null,
              prepositionCase: null,
              isMain: true,
              examples: [{ german: 'Warte hier.' }, { german: 'Ich warte schon lange.' }],
            },
          ],
        }),
      ]),
    ).toEqual([])
  })
})

/** Deterministic order so distractor assertions never flake. */
const fixedRng = () => 0

function prepSource(overrides: Partial<VerbPrepSource> = {}): VerbPrepSource {
  return {
    wordId: 'w1',
    meaningId: 'w1:0',
    lemma: 'warten',
    mainVerb: 'warten',
    groupKey: 'warten',
    persian: 'صبر کردن',
    germanExplanation: 'Sich geduldig auf etwas einstellen.',
    preposition: 'auf',
    prepositionCase: 'akkusativ',
    examples: ['Ich warte auf den Bus.', 'Sie wartet auf mich.'],
    ...overrides,
  }
}

describe('buildVerbPrepQuestions', () => {
  it('offers four options with exactly one correct from the canonical list', () => {
    const [question] = buildVerbPrepQuestions([prepSource()], 10, fixedRng)

    expect(question?.correct).toBe('auf + Akkusativ')
    expect(question?.options).toHaveLength(4)
    expect(new Set(question?.options).size).toBe(4)
    expect(question?.options).toContain('auf + Akkusativ')
    // Same preposition, other case: eligible on purpose, it tests case knowledge.
    expect(question?.options).toContain('auf + Dativ')
    for (const option of question?.options.filter((o) => o !== question?.correct) ?? []) {
      expect(verbPrepOptionPool()).toContain(option)
    }
    expect(question?.sentence).toContain('____')
  })

  it('never borrows another verb’s preposition for the wrong answers', () => {
    // `gegen` is outside the compact core: it must never leak across verbs.
    const exotic = prepSource({
      wordId: 'w2',
      meaningId: 'w2:0',
      lemma: 'kämpfen',
      mainVerb: 'kämpfen',
      groupKey: 'kämpfen',
      preposition: 'gegen',
      prepositionCase: 'akkusativ',
      examples: ['Er kämpft gegen das Unrecht.', 'Sie kämpft gegen ihn.'],
    })
    const questions = buildVerbPrepQuestions([prepSource(), exotic], 10, fixedRng)

    expect(questions).toHaveLength(2)
    const plain = questions.find((q) => q.wordId === 'w1')!
    expect(plain.options).not.toContain('gegen + Akkusativ')
    // …while the exotic preposition still works as a correct answer itself.
    const custom = questions.find((q) => q.wordId === 'w2')!
    expect(custom.correct).toBe('gegen + Akkusativ')
    expect(custom.options).toHaveLength(4)
  })

  it('excludes the same word’s other meanings but allows the other case', () => {
    const first = prepSource({ meaningId: 'w1:0' })
    const second = prepSource({
      meaningId: 'w1:1',
      preposition: 'an',
      prepositionCase: 'dativ',
      examples: ['Ich denke an dich.', 'Denk an mich.'],
    })
    const questions = buildVerbPrepQuestions([first, second], 10, fixedRng)

    expect(questions).toHaveLength(2)
    const aufQuestion = questions.find((q) => q.meaningId === 'w1:0')!
    // The sibling meaning's pair is out; the correct answer stays in.
    expect(aufQuestion.options).not.toContain('an + Dativ')
    expect(aufQuestion.options).toContain('auf + Akkusativ')
    const anQuestion = questions.find((q) => q.meaningId === 'w1:1')!
    expect(anQuestion.options).not.toContain('auf + Akkusativ')
    expect(anQuestion.options).toContain('an + Dativ')
  })

  it('skips meanings whose examples never contain the preposition', () => {
    const questions = buildVerbPrepQuestions(
      [prepSource({ examples: ['Warte hier.', 'Ich warte schon lange.'] })],
      10,
      fixedRng,
    )
    expect(questions).toEqual([])
  })
})
