import { beforeEach, describe, expect, it } from 'vitest'
import {
  cefrAtLeast,
  clearPersianLevelMemory,
  readPersianLevel,
  writePersianLevels,
} from './persianLevels'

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

describe('Persian level cache', () => {
  beforeEach(() => {
    localStorage.clear()
    clearPersianLevelMemory()
  })

  it('distinguishes never-seen from a cached unknown level', () => {
    expect(readPersianLevel('fange')).toBeUndefined()
    writePersianLevels([
      { selection: 'fange', level: 'A2' },
      { selection: 'Holz', level: null },
    ])
    expect(readPersianLevel('fange')).toBe('A2')
    expect(readPersianLevel('Holz')).toBeNull()
  })

  it('is case- and whitespace-insensitive and survives a memory reset', () => {
    writePersianLevels([{ selection: '  Bank ', level: 'B2' }])
    expect(readPersianLevel('bank')).toBe('B2')
    clearPersianLevelMemory()
    expect(readPersianLevel('BANK')).toBe('B2')
  })

  it('compares levels on the A1 to C2 scale', () => {
    expect(cefrAtLeast('B1', 'B1')).toBe(true)
    expect(cefrAtLeast('C2', 'B1')).toBe(true)
    expect(cefrAtLeast('A2', 'B1')).toBe(false)
  })
})
