import { describe, expect, it } from 'vitest'
import {
  activeFilterCount,
  EMPTY_FILTERS,
  matchesFilters,
  planBulkSmartDeleteInCategory,
  planCopy,
  planMove,
  planMoveFromCategory,
  planMoveFromSection,
  planSmartDelete,
  planSmartDeleteInCategory,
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

  it('moves from the current section only, keeping every other link', () => {
    expect(planMoveFromSection(['a', 'b'], 'a', 'c')).toEqual({
      linksToAdd: ['c'],
      linksToRemove: ['a'],
    })
    expect(planMoveFromSection(['a', 'b'], 'a', 'b')).toEqual({
      linksToAdd: [],
      linksToRemove: ['a'],
    })
    expect(planMoveFromSection(['b'], 'a', 'c')).toEqual({
      linksToAdd: ['c'],
      linksToRemove: [],
    })
    expect(planMoveFromSection(['a', 'b'], 'a', 'a')).toEqual({
      linksToAdd: [],
      linksToRemove: [],
    })
  })

  it('moves from the current category only, keeping outside links', () => {
    expect(planMoveFromCategory(['a1', 'a2', 'b1'], ['a1', 'a2'], 'b2')).toEqual({
      linksToAdd: ['b2'],
      linksToRemove: ['a1', 'a2'],
    })
    expect(planMoveFromCategory(['a1', 'b1'], ['a1', 'a2'], 'a2')).toEqual({
      linksToAdd: ['a2'],
      linksToRemove: ['a1'],
    })
    expect(planMoveFromCategory(['b1'], ['a1', 'a2'], 'b2')).toEqual({
      linksToAdd: ['b2'],
      linksToRemove: [],
    })
    expect(planMoveFromCategory(['a1'], ['a1', 'a2'], 'a1')).toEqual({
      linksToAdd: [],
      linksToRemove: [],
    })
  })

  it('smart delete unlinks when other sections remain, otherwise deletes', () => {
    expect(planSmartDelete(['a', 'b'], 'a')).toBe('unlink')
    expect(planSmartDelete(['a'], 'a')).toBe('delete')
    expect(planSmartDelete(['a', 'b'], null)).toBe('delete')
  })

  it('category smart delete unlinks when sections outside remain, otherwise deletes', () => {
    expect(planSmartDeleteInCategory(['a1', 'b1'], ['a1', 'a2'])).toBe('unlink')
    expect(planSmartDeleteInCategory(['a1', 'a2'], ['a1', 'a2'])).toBe('delete')
    expect(planSmartDeleteInCategory(['b1'], ['a1', 'a2'])).toBe('delete')
    expect(planSmartDeleteInCategory([], ['a1', 'a2'])).toBe('delete')
  })

  it('plans bulk category smart deletes per word', () => {
    expect(
      planBulkSmartDeleteInCategory(
        [
          { wordId: 'w1', sectionIds: ['a1', 'b1'] },
          { wordId: 'w2', sectionIds: ['a1'] },
        ],
        ['a1', 'a2'],
      ),
    ).toEqual({ unlinkWordIds: ['w1'], deleteWordIds: ['w2'] })
  })

  it('counts direct category links when deciding a category smart delete', () => {
    expect(planSmartDeleteInCategory([], ['a1'], 'c1', ['c1'])).toBe('delete')
    expect(planSmartDeleteInCategory([], ['a1'], 'c1', ['c1', 'c2'])).toBe('unlink')
    expect(planSmartDeleteInCategory(['b1'], ['a1'], 'c1', ['c1'])).toBe('unlink')
    expect(
      planBulkSmartDeleteInCategory(
        [
          { wordId: 'w1', sectionIds: [], categoryIds: ['c1'] },
          { wordId: 'w2', sectionIds: [], categoryIds: ['c1', 'c2'] },
        ],
        ['a1'],
        'c1',
      ),
    ).toEqual({ unlinkWordIds: ['w2'], deleteWordIds: ['w1'] })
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
        similarWords: [],
        examples: [
          { german: 'Ich gebe die Hausaufgabe ab.' },
          { german: 'Er gab gestern den Schlüssel ab.' },
        ],
      },
    ],
  }

  it('filters by type and importance', () => {
    expect(matchesFilters(word, EMPTY_FILTERS)).toBe(true)
    expect(matchesFilters(word, { ...EMPTY_FILTERS, type: 'noun' })).toBe(false)
    expect(matchesFilters(word, { ...EMPTY_FILTERS, importantOnly: true })).toBe(true)
  })

  it('searches the title only, never meanings or examples', () => {
    expect(matchesFilters(word, { ...EMPTY_FILTERS, q: 'abgeben' })).toBe(true)
    expect(matchesFilters(word, { ...EMPTY_FILTERS, q: 'hausaufgabe' })).toBe(false)
    expect(matchesFilters(word, { ...EMPTY_FILTERS, q: 'تحویل' })).toBe(false)
    expect(matchesFilters(word, { ...EMPTY_FILTERS, q: 'zzz' })).toBe(false)
  })
})
