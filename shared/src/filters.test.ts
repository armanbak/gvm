import { describe, expect, it } from 'vitest'
import {
  EMPTY_FILTERS,
  activeFilterCount,
  filterSearchParams,
  matchesFilters,
  sortWords,
  type FilterState,
} from './filters'
import type { StoredWord } from './schemas'

interface WordFixture {
  id?: string
  lemma?: string
  isImportant?: boolean
  createdAt?: string
}

function makeWord(overrides: WordFixture = {}): StoredWord {
  return {
    type: 'noun',
    lemma: overrides.lemma ?? 'Bahnhof',
    cefrLevel: 'A1',
    isImportant: overrides.isImportant ?? false,
    knownStatus: 'unknown',
    notes: null,
    details: { article: 'der', plural: 'Bahnhöfe', genitive: 'des Bahnhofs' },
    meanings: [
      {
        persian: 'ایستگاه قطار',
        germanExplanation: 'Wo Züge halten',
        persianNote: null,
        preposition: null,
        prepositionCase: null,
        isMain: true,
        similarWords: [],
        examples: [
          { german: 'Ich warte am Bahnhof.' },
          { german: 'Der Bahnhof ist nah.' },
        ],
      },
    ],
    id: overrides.id ?? 'w1',
    createdAt: overrides.createdAt ?? '2026-01-01',
    updatedAt: '2026-01-01',
    sectionIds: [],
  }
}

describe('activeFilterCount', () => {
  it('counts only the filters that differ from the neutral default', () => {
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0)
    expect(activeFilterCount({ ...EMPTY_FILTERS, type: 'verb', importantOnly: true })).toBe(2)
    expect(activeFilterCount({ ...EMPTY_FILTERS, q: '  ' })).toBe(0)
  })
})

describe('matchesFilters', () => {
  const word = makeWord()

  it('passes everything when the filters are neutral', () => {
    expect(matchesFilters(word, EMPTY_FILTERS)).toBe(true)
  })

  it('filters on type, article and learning status together', () => {
    expect(matchesFilters(word, { ...EMPTY_FILTERS, type: 'verb' })).toBe(false)

    const noun: FilterState = { ...EMPTY_FILTERS, article: 'der', known: 'unknown' }
    expect(matchesFilters(word, noun)).toBe(true)
    expect(matchesFilters(word, { ...noun, article: 'die' })).toBe(false)
    expect(matchesFilters(word, { ...noun, known: 'known' })).toBe(false)
  })

  it('searches the title only, never meanings or examples', () => {
    expect(matchesFilters(word, { ...EMPTY_FILTERS, q: 'bahnhof' })).toBe(true)
    expect(matchesFilters(word, { ...EMPTY_FILTERS, q: 'Bahn' })).toBe(true)
    expect(matchesFilters(word, { ...EMPTY_FILTERS, q: 'ایستگاه' })).toBe(false)
    expect(matchesFilters(word, { ...EMPTY_FILTERS, q: 'warte' })).toBe(false)
    expect(matchesFilters(word, { ...EMPTY_FILTERS, q: 'Autobahn' })).toBe(false)
  })
})

describe('sortWords', () => {
  const a = makeWord({ lemma: 'Apfel', id: 'a', createdAt: '2026-01-02' })
  const b = makeWord({ lemma: 'Brot', id: 'b', isImportant: true, createdAt: '2026-01-03' })
  const c = makeWord({ lemma: 'Zug', id: 'c', createdAt: '2026-01-01' })

  it('sorts newest first, alphabetically, or by the star', () => {
    expect(sortWords([a, b, c], 'newest').map((w) => w.id)).toEqual(['b', 'a', 'c'])
    expect(sortWords([c, a, b], 'az').map((w) => w.lemma)).toEqual(['Apfel', 'Brot', 'Zug'])
    expect(sortWords([a, c, b], 'important').map((w) => w.id)).toEqual(['b', 'a', 'c'])
  })
})

describe('filterSearchParams', () => {
  it('serialises only the active filters', () => {
    expect(filterSearchParams(EMPTY_FILTERS)).toEqual({})
    expect(filterSearchParams({ ...EMPTY_FILTERS, type: 'verb', q: 'gehen' })).toEqual({
      type: 'verb',
      q: 'gehen',
    })
  })
})
