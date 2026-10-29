import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearPersianMemory,
  persianCacheKey,
  readPersianCache,
  writePersianCache,
} from './persianCache'

// The unit config runs `.test.ts` files in node, where localStorage is missing.
if (typeof localStorage === 'undefined') {
  const store = new Map<string, string>()
  const stub = {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => void store.set(key, String(value)),
    removeItem: (key: string) => void store.delete(key),
    clear: () => void store.clear(),
  }
  Object.defineProperty(globalThis, 'localStorage', { value: stub, configurable: true })
}

describe('instant Persian cache', () => {
  beforeEach(() => {
    localStorage.clear()
    clearPersianMemory()
  })

  it('keeps meaning isolated per video and per sentence', () => {
    writePersianCache('yt:one', 'Bank', 'Die Bank ist aus Holz.', {
      persian: 'نیمکت',
      persianNote: null,
      error: null,
      source: 'ai',
    })
    writePersianCache('yt:one', 'Bank', 'Ich gehe zur Bank.', {
      persian: 'بانک',
      persianNote: 'مکان مالی',
      error: null,
      source: 'library',
    })

    expect(readPersianCache('yt:one', 'Bank', 'Die Bank ist aus Holz.')).toMatchObject({
      persian: 'نیمکت',
      source: 'ai',
    })
    expect(readPersianCache('yt:one', 'Bank', 'Ich gehe zur Bank.')).toMatchObject({
      persian: 'بانک',
      persianNote: 'مکان مالی',
      source: 'library',
    })
    expect(readPersianCache('yt:two', 'Bank', 'Die Bank ist aus Holz.')).toBeNull()
    expect(readPersianCache('yt:one', 'Bank', 'Noch ein Satz.')).toBeNull()
    expect(readPersianCache(null, 'Bank', 'Die Bank ist aus Holz.')).toBeNull()
  })

  it('reloads persisted answers after the in-memory mirror is cleared', () => {
    writePersianCache('yt:one', 'Haus', 'Das Haus ist groß.', {
      persian: 'خانه',
      persianNote: null,
      error: null,
      source: 'library',
    })
    clearPersianMemory()

    expect(readPersianCache('yt:one', 'Haus', 'Das Haus ist groß.')).toEqual({
      persian: 'خانه',
      persianNote: null,
      error: null,
      source: 'library',
    })
  })

  it('normalizes spacing and case in the key, but not the sentence', () => {
    expect(persianCacheKey('  Haus ', 'Ein Satz.')).toBe(persianCacheKey('haus', ' Ein Satz. '))
    expect(persianCacheKey('Haus', 'Ein Satz.')).not.toBe(persianCacheKey('Haus', 'Anderer Satz.'))
  })

  it('never stores an empty or failed answer', () => {
    writePersianCache('yt:one', 'Haus', 'Ein Satz.', {
      persian: null,
      persianNote: null,
      error: 'No answer.',
    })
    expect(readPersianCache('yt:one', 'Haus', 'Ein Satz.')).toBeNull()
    expect(localStorage.getItem('wortschatz.persianCache.v4:yt%3Aone')).toBeNull()
  })
})
