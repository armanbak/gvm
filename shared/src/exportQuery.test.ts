import { describe, expect, it } from 'vitest'
import { countWrapperWords, exportEntrySchema, exportQueryParams } from './index'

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

  it('counts a multi-section copy once, not once per folder', () => {
    const entry = exportEntrySchema.parse({
      id: 'w1',
      type: 'noun',
      lemma: 'Bahnhof',
      details: { article: 'der', plural: 'die Bahnhöfe' },
      meanings: [
        {
          isMain: true,
          persian: 'یک واژه',
          germanExplanation: 'Ein Wort.',
          examples: [
            { de: 'Ein Satz.' },
            { de: 'Noch einer.' },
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
    ).toBe(1)
  })

  it('counts two different words with the same lemma separately', () => {
    const entry = exportEntrySchema.parse({
      id: 'w1',
      type: 'noun',
      lemma: 'Bank',
      details: { article: 'die', plural: 'die Bänke' },
      meanings: [
        {
          isMain: true,
          persian: 'نیمکت',
          germanExplanation: 'Ein Sitzmöbel.',
          examples: [
            { de: 'Die Bank ist frei.' },
            { de: 'Setz dich auf die Bank.' },
          ],
        },
      ],
      isImportant: false,
      knownStatus: 'unknown',
    })
    const other = { ...entry, id: 'w2', notes: 'a different sense' }
    expect(
      countWrapperWords({
        format: 'wortschatz-export',
        version: 1,
        exportedAt: '2026-10-01T12:00:00.000Z',
        scope: 'backup',
        categories: [
          { name: 'Travel', color: 'teal', sections: [{ name: 'Airport', words: [entry] }] },
        ],
        words: [other],
      }),
    ).toBe(2)
  })
})
