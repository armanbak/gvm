import { describe, expect, it } from 'vitest'
import { buildSearchParams, parseSearchSuggestions } from './youtubeBrowse'

describe('buildSearchParams', () => {
  it('encodes each result type with YouTube’s protobuf bytes', () => {
    expect(buildSearchParams('all')).toBeNull()
    expect(buildSearchParams('video')).toBe('EgIQAQ==')
    expect(buildSearchParams('channel')).toBe('EgIQAg==')
    expect(buildSearchParams('playlist')).toBe('EgIQAw==')
    expect(buildSearchParams('live')).toBe('EgJAAQ==')
  })

  it('encodes sort, upload date and duration filters', () => {
    expect(buildSearchParams('all', { sort: 'date' })).toBe('CAI=')
    expect(buildSearchParams('all', { sort: 'views' })).toBe('CAM=')
    expect(buildSearchParams('all', { sort: 'rating' })).toBe('CAE=')
    expect(buildSearchParams('video', { uploaded: 'today' })).toBe('EgQIAhAB')
    expect(buildSearchParams('all', { duration: 'short' })).toBe('EgIYAQ==')
    expect(buildSearchParams('all', { sort: 'views', duration: 'long' })).toBe('CAMSAhgD')
  })

  it('combines sort and nested filters in one params value', () => {
    expect(
      buildSearchParams('video', {
        sort: 'date',
        uploaded: 'today',
        duration: 'short',
      }),
    ).toBe('CAISBggCEAEYAQ==')
  })
})

describe('parseSearchSuggestions', () => {
  it('reads the Firefox suggest shape and trims the list', () => {
    expect(
      parseSearchSuggestions(
        JSON.stringify(['kurz', ['kurz gesagt', 'kurzgesagt deutsch', 42], [], {}]),
      ),
    ).toEqual(['kurz gesagt', 'kurzgesagt deutsch'])
  })

  it('returns an empty list for broken or unexpected payloads', () => {
    expect(parseSearchSuggestions('not json')).toEqual([])
    expect(parseSearchSuggestions(JSON.stringify({ items: [] }))).toEqual([])
    expect(parseSearchSuggestions(JSON.stringify(['x']))).toEqual([])
  })
})
