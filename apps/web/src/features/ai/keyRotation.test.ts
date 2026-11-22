import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  forgetInteractiveKeySlot,
  knownInteractiveKeySlot,
  nextInteractiveKeyOffset,
  rememberInteractiveKeySlot,
  resetInteractiveKeyOffset,
} from './keyRotation'

/** The unit suite runs in node; give the storage-backed affinity a DOM-like map. */
function memoryStorage(): Storage {
  const values = new Map<string, string>()
  return {
    get length() {
      return values.size
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => {
      values.delete(key)
    },
    setItem: (key, value) => {
      values.set(key, String(value))
    },
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('nextInteractiveKeyOffset', () => {
  beforeEach(() => {
    resetInteractiveKeyOffset()
  })

  it('advances one slot per lookup so consecutive taps use different keys', () => {
    const first = nextInteractiveKeyOffset()
    expect(nextInteractiveKeyOffset()).toBe(first + 1)
    expect(nextInteractiveKeyOffset()).toBe(first + 2)
  })

  it('stays inside the request schema limit', () => {
    for (let index = 0; index < 5000; index += 1) {
      expect(nextInteractiveKeyOffset()).toBeLessThanOrEqual(1_000_000)
    }
  })
})

describe('remembered interactive key slot', () => {
  const model = 'gemini-3.5-flash-lite'

  beforeEach(() => {
    forgetInteractiveKeySlot(model)
  })

  it('returns null until a key answers', () => {
    expect(knownInteractiveKeySlot(model)).toBeNull()
  })

  it('remembers the slot per model', () => {
    rememberInteractiveKeySlot(model, 7)
    expect(knownInteractiveKeySlot(model)).toBe(7)
    expect(knownInteractiveKeySlot('gemini-3.5-flash')).toBeNull()
  })

  it('ignores malformed slots', () => {
    localStorage.setItem(`wortschatz.instant-key-slot.${model}`, '-1')
    expect(knownInteractiveKeySlot(model)).toBeNull()
    localStorage.setItem(`wortschatz.instant-key-slot.${model}`, 'not-a-number')
    expect(knownInteractiveKeySlot(model)).toBeNull()
  })

  it('forgets a slot on request', () => {
    rememberInteractiveKeySlot(model, 3)
    forgetInteractiveKeySlot(model)
    expect(knownInteractiveKeySlot(model)).toBeNull()
  })
})
