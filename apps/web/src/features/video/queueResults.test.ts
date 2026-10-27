import { describe, expect, it, beforeEach } from 'vitest'
import {
  DISMISSED_STORAGE_KEY,
  dismissedStorageKey,
  linkCachedResults,
  loadCachedResults,
  loadDismissedIds,
  persistCachedResults,
  persistDismissedIds,
  removeCachedResults,
  resultsStorageKey,
  RESULTS_STORAGE_KEY,
  type CachedLookup,
} from './queueResults'
import type { QueueItem } from './queueSlice'

// The unit config runs `.test.ts` files in node, where localStorage is missing.
if (typeof localStorage === 'undefined') {
  const store = new Map<string, string>()
  const stub = {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => void store.set(key, String(value)),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  }
  Object.defineProperty(globalThis, 'localStorage', { value: stub, configurable: true })
}

function item(id: string, surface = 'Haus'): QueueItem {
  return {
    id,
    surface,
    sentence: 'Ein Satz.',
    videoId: 'dQw4w9WgXcQ',
    videoTitle: 'T',
    time: 1,
    groupId: null,
    categoryId: null,
  }
}

const WORD = {
  lemma: 'Haus',
  type: 'noun',
  cefrLevel: 'A1',
  details: { article: 'das', plural: 'Häuser' },
  meanings: [
    {
      isMain: true,
      persian: 'خانه',
      germanExplanation: 'Ein Gebäude.',
      examples: [{ de: 'Das Haus ist groß.' }, { de: 'Die Häuser sind alt.' }],
    },
  ],
  needsReview: false,
  reviewNote: null,
}

function entry(id: string): CachedLookup {
  return { item: item(id), word: { ...WORD } as CachedLookup['word'] }
}

describe('queueResults cache', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('round-trips fetched meanings', () => {
    persistCachedResults([entry('q1'), entry('q2')])
    const loaded = loadCachedResults()
    expect(loaded.map((e) => e.item.id)).toEqual(['q1', 'q2'])
    expect(loaded[0]?.word.lemma).toBe('Haus')
  })

  it('keeps cached meanings in each video’s own bucket', () => {
    persistCachedResults([entry('q1')], 'yt:one')
    persistCachedResults([entry('q2')], 'yt:two')

    expect(loadCachedResults('yt:one').map((e) => e.item.id)).toEqual(['q1'])
    expect(loadCachedResults('yt:two').map((e) => e.item.id)).toEqual(['q2'])
    expect(loadCachedResults('yt:three')).toEqual([])
    expect(localStorage.getItem(resultsStorageKey('yt:one'))).not.toBeNull()
    expect(localStorage.getItem(resultsStorageKey('yt:two'))).not.toBeNull()
  })

  it('migrates the legacy results into the matching video bucket', () => {
    localStorage.setItem(RESULTS_STORAGE_KEY, JSON.stringify([{ item: item('q1'), word: WORD }]))

    expect(loadCachedResults('yt:dQw4w9WgXcQ').map((e) => e.item.id)).toEqual(['q1'])
    expect(localStorage.getItem(resultsStorageKey('yt:dQw4w9WgXcQ'))).not.toBeNull()
    expect(loadCachedResults('yt:another')).toEqual([])
  })

  it('removes only the selected video’s cached meanings', () => {
    persistCachedResults([entry('q1'), entry('q2')], 'yt:one')
    persistCachedResults([entry('q2')], 'yt:two')

    removeCachedResults(new Set(['q1']), 'yt:one')
    expect(loadCachedResults('yt:one').map((e) => e.item.id)).toEqual(['q2'])
    expect(loadCachedResults('yt:two').map((e) => e.item.id)).toEqual(['q2'])
  })

  it('returns empty without storage and survives garbage', () => {
    expect(loadCachedResults()).toEqual([])
    localStorage.setItem(RESULTS_STORAGE_KEY, 'not json{')
    expect(loadCachedResults()).toEqual([])
    localStorage.setItem(RESULTS_STORAGE_KEY, JSON.stringify({ nope: true }))
    expect(loadCachedResults()).toEqual([])
  })

  it('drops rows with bad items or invalid words', () => {
    localStorage.setItem(
      RESULTS_STORAGE_KEY,
      JSON.stringify([
        { item: item('q1'), word: WORD },
        { item: { surface: 'x' }, word: WORD },
        { item: item('q2'), word: { lemma: '', type: 'noun', meanings: [] } },
        null,
      ]),
    )
    expect(loadCachedResults().map((e) => e.item.id)).toEqual(['q1'])
  })

  it('links to live queue items and prunes removed ones', () => {
    const live = [item('q1'), item('q3')]
    const linked = linkCachedResults([entry('q1'), entry('q2'), entry('q1')], live)
    expect(linked.map((e) => e.item.id)).toEqual(['q1'])
    // Snapshots are replaced by the live item object.
    expect(linked[0]?.item).toBe(live[0])
  })

  it('removes cached meanings by id', () => {
    persistCachedResults([entry('q1'), entry('q2')])
    removeCachedResults(new Set(['q1']))
    expect(loadCachedResults().map((e) => e.item.id)).toEqual(['q2'])
    removeCachedResults([])
    expect(loadCachedResults().map((e) => e.item.id)).toEqual(['q2'])
  })

  it('round-trips manually cleared ids and survives garbage', () => {
    expect(loadDismissedIds()).toEqual(new Set())
    persistDismissedIds(new Set(['q1', 'q2']))
    expect(loadDismissedIds()).toEqual(new Set(['q1', 'q2']))
    localStorage.setItem(DISMISSED_STORAGE_KEY, 'not json{')
    expect(loadDismissedIds()).toEqual(new Set())
    localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify({ nope: true }))
    expect(loadDismissedIds()).toEqual(new Set())
  })

  it('keeps dismissed ids isolated per video', () => {
    persistDismissedIds(['q1'], 'yt:one')
    persistDismissedIds(['q2'], 'yt:two')

    expect(loadDismissedIds('yt:one')).toEqual(new Set(['q1']))
    expect(loadDismissedIds('yt:two')).toEqual(new Set(['q2']))
    expect(localStorage.getItem(dismissedStorageKey('yt:one'))).not.toBeNull()
  })
})
