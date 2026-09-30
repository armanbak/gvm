import { describe, expect, it } from 'vitest'
import { EMPTY_FILTERS } from '@wortschatz/shared'
import { parseLibraryState, serialiseLibraryState, toListQuery } from './libraryState'

describe('parseLibraryState', () => {
  it('falls back to neutral defaults for an empty query string', () => {
    expect(parseLibraryState(new URLSearchParams())).toEqual({
      filters: EMPTY_FILTERS,
      sort: 'newest',
    })
  })

  it('reads every filter back out of the url', () => {
    const params = new URLSearchParams(
      'type=verb&article=der&known=known&important=1&cefr=B1&multi=1&q=gehen&sort=az',
    )
    const state = parseLibraryState(params)
    expect(state.filters).toEqual({
      type: 'verb',
      article: 'der',
      known: 'known',
      importantOnly: true,
      cefr: 'B1',
      multiMeaningOnly: true,
      q: 'gehen',
    })
    expect(state.sort).toBe('az')
  })

  it('ignores values the schema rejects instead of throwing', () => {
    const state = parseLibraryState(new URLSearchParams('type=banana&sort=sideways'))
    expect(state.filters.type).toBe('all')
    expect(state.sort).toBe('newest')
  })
})

describe('serialiseLibraryState', () => {
  it('round-trips through the url', () => {
    const state = parseLibraryState(new URLSearchParams('type=noun&important=1&sort=important'))
    expect(parseLibraryState(serialiseLibraryState(state))).toEqual(state)
  })

  it('keeps the url short by omitting neutral values', () => {
    expect(serialiseLibraryState({ filters: EMPTY_FILTERS, sort: 'newest' }).toString()).toBe('')
  })
})

describe('toListQuery', () => {
  it('drops neutral filters so they never reach the api', () => {
    expect(toListQuery({ filters: EMPTY_FILTERS, sort: 'newest' })).toEqual({
      sort: 'newest',
    })
  })

  it('keeps only what is actually set', () => {
    const query = toListQuery({
      filters: { ...EMPTY_FILTERS, type: 'verb', importantOnly: true, q: '  gehen  ' },
      sort: 'az',
    })
    expect(query).toEqual({ type: 'verb', important: '1', q: 'gehen', sort: 'az' })
  })
})
