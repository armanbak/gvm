import { beforeEach, describe, expect, it } from 'vitest'
import {
  clampSubtitleShift,
  formatSubtitleShift,
  readSubtitleOffset,
  writeSubtitleOffset,
} from './subtitleOffset'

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

describe('subtitleOffset', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('defaults to in sync and round-trips per video', () => {
    expect(readSubtitleOffset('local:clip.mp4:5:1')).toBe(0)
    writeSubtitleOffset('local:clip.mp4:5:1', 1.5)
    writeSubtitleOffset('yt:other', -2)
    expect(readSubtitleOffset('local:clip.mp4:5:1')).toBe(1.5)
    expect(readSubtitleOffset('yt:other')).toBe(-2)
    expect(readSubtitleOffset(null)).toBe(0)
    expect(readSubtitleOffset(undefined)).toBe(0)
  })

  it('snaps to tenths and clamps to the supported range', () => {
    expect(clampSubtitleShift(1.24)).toBe(1.2)
    expect(clampSubtitleShift(1.26)).toBe(1.3)
    expect(clampSubtitleShift(-0.04)).toBe(0)
    expect(clampSubtitleShift(999)).toBe(120)
    expect(clampSubtitleShift(-999)).toBe(-120)
    expect(clampSubtitleShift(Number.NaN)).toBe(0)
  })

  it('forgetting a zero shift removes the entry', () => {
    writeSubtitleOffset('yt:abc', 2)
    writeSubtitleOffset('yt:abc', 0)
    expect(readSubtitleOffset('yt:abc')).toBe(0)
    expect(localStorage.getItem('wortschatz.subtitleOffset.v1:yt%3Aabc')).toBeNull()
  })

  it('tolerates garbage in storage', () => {
    localStorage.setItem('wortschatz.subtitleOffset.v1:yt%3Aabc', 'not-a-number')
    expect(readSubtitleOffset('yt:abc')).toBe(0)
  })

  it('formats the readout with sign and direction', () => {
    expect(formatSubtitleShift(0)).toBe('0.0s')
    expect(formatSubtitleShift(1.5)).toBe('+1.5s')
    expect(formatSubtitleShift(-0.5)).toBe('-0.5s')
  })
})
