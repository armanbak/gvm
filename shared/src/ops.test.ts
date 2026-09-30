import { describe, expect, it } from 'vitest'
import {
  activeFilterCount,
  EMPTY_FILTERS,
  matchesFilters,
  planCopy,
  planMove,
  planSmartDelete,
  setMainMeaning,
} from '../src'

describe('section operation plans', () => {
  it('copies without dropping existing links', () => {
    expect(planCopy(['a', 'b'], 'c')).toEqual({ linksToAdd: ['c'], linksToRemove: [] })
    expect(planCopy(['a', 'b'], 'a')).toEqual({ linksToAdd: [], linksToRemove: [] })
  })

  it('moves into the target section only', () => {
    expect(planMove(['a', 'b'], 'c')).toEqual({ linksToAdd: ['c'], linksToRemove: ['a', 'b'] })
    expect(planMove(['a', 'b'], 'a')).toEqual({ linksToAdd: [], linksToRemove: ['b'] })
  })

  it('smart delete unlinks when other sections remain, otherwise deletes', () => {
    expect(planSmartDelete(['a', 'b'], 'a')).toBe('unlink')
    expect(planSmartDelete(['a'], 'a')).toBe('delete')
    expect(planSmartDelete(['a', 'b'], null)).toBe('delete')
  })
})

describe('main meaning rule', () => {
  it('marks exactly one meaning as main', () => {
    const meanings = [{ isMain: true }, { isMain: false }, { isMain: false }]
    expect(setMainMeaning(meanings, 2).map((m) => m.isMain)).toEqual([false, false, true])
  })
})

describe('active filter count', () => {
  it('counts only non-default filters', () => {
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0)
    expect(activeFilterCount({ ...EMPTY_FILTERS, type: 'verb', importantOnly: true })).toBe(2)
    expect(activeFilterCount({ ...EMPTY_FILTERS, q: '  ' })).toBe(0)
  })
})

describe('matchesFilters', () => {
  const word = {
    lemma: 'abgeben',
    type: 'verb' as const,
    cefrLevel: 'A1' as const,
    isImportant: true,
    knownStatus: 'unknown' as const,
    notes: null,
    details: {
      mainVerb: 'geben',
      praeteritum: 'gab',
      partizipPerfekt: 'abgegeben',
      auxiliary: 'haben' as const,
      isReflexive: false,
      reflexiveCase: null,
      isSeparable: true,
    },
    meanings: [
      {
        persian: 'تحویل دادن',
        germanExplanation: 'Etwas bei einer Stelle ablegen.',
        persianNote: null,
        preposition: null,
        prepositionCase: null,
        isMain: true,
        examples: [
          { german: 'Ich gebe die Hausaufgabe ab.', persian: 'من تکلیف را تحویل می‌دهم.' },
          { german: 'Er gab gestern den Schlüssel ab.', persian: 'او دیروز کلید را تحویل داد.' },
        ],
      },
    ],
  }

  it('filters by type and importance', () => {
    expect(matchesFilters(word, EMPTY_FILTERS)).toBe(true)
    expect(matchesFilters(word, { ...EMPTY_FILTERS, type: 'noun' })).toBe(false)
    expect(matchesFilters(word, { ...EMPTY_FILTERS, importantOnly: true })).toBe(true)
  })

  it('searches lemma, Persian and examples', () => {
    expect(matchesFilters(word, { ...EMPTY_FILTERS, q: 'hausaufgabe' })).toBe(true)
    expect(matchesFilters(word, { ...EMPTY_FILTERS, q: 'تحویل' })).toBe(true)
    expect(matchesFilters(word, { ...EMPTY_FILTERS, q: 'zzz' })).toBe(false)
  })
})
