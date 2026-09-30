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
