import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addReaderQueue,
  clearReaderQueue,
  loadReaderQueue,
  removeReaderQueue,
  toggleReaderQueue,
} from './readerQueue'

function memoryStorage(): Storage {
  const values = new Map<string, string>()
  return {
    get length() {
      return values.size
    },
    clear: () => values.clear(),
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => {
      values.delete(key)
    },
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
  }
}

describe('reader queue', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { localStorage: memoryStorage() })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('adds new phrases first and ignores case-insensitive duplicates', () => {
    clearReaderQueue()
    addReaderQueue('sich interessieren')
    addReaderQueue('der Bahnhof')
    addReaderQueue('Sich interessieren')
    expect(loadReaderQueue()).toEqual(['der Bahnhof', 'sich interessieren'])
  })

  it('removes one entry and clears the rest', () => {
    clearReaderQueue()
    addReaderQueue('eins')
    addReaderQueue('zwei')
    expect(removeReaderQueue('eins')).toEqual(['zwei'])
    clearReaderQueue()
    expect(loadReaderQueue()).toEqual([])
  })

  it('removes a case-insensitive match too', () => {
    clearReaderQueue()
    addReaderQueue('der Bahnhof')
    expect(removeReaderQueue('DER BAHNHOF')).toEqual([])
  })

  it('toggles an entry off on the second tap', () => {
    clearReaderQueue()
    expect(toggleReaderQueue('der Bahnhof')).toEqual({
      queue: ['der Bahnhof'],
      added: true,
    })
    expect(toggleReaderQueue('der bahnhof')).toEqual({ queue: [], added: false })
    expect(loadReaderQueue()).toEqual([])
  })
})
