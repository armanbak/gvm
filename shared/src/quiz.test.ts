import { describe, expect, it } from 'vitest'
import { verbGroupKey, verbPrepSources } from './quiz'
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
