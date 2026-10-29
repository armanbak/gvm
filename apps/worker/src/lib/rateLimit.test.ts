import { describe, expect, it } from 'vitest'
import { allowAiRequest, allowPrefetchRequest } from './rateLimit'

describe('AI rate limits', () => {
  it('throttles interactive calls after thirty in a minute', () => {
    const ip = 'test-interactive'
    for (let index = 0; index < 30; index += 1) {
      expect(allowAiRequest(ip, 1_000).allowed).toBe(true)
    }
    const limited = allowAiRequest(ip, 1_000)
    expect(limited.allowed).toBe(false)
    expect(limited.retryAfterSeconds).toBeGreaterThan(0)
  })

  it('keeps a separate, larger prefetch bucket', () => {
    const ip = 'test-prefetch'
    for (let index = 0; index < 30; index += 1) allowAiRequest(ip, 1_000)
    expect(allowAiRequest(ip, 1_000).allowed).toBe(false)
    // The interactive bucket being full must not block warming.
    for (let index = 0; index < 60; index += 1) {
      expect(allowPrefetchRequest(ip, 1_000).allowed).toBe(true)
    }
    expect(allowPrefetchRequest(ip, 1_000).allowed).toBe(false)
  })

  it('slides hits out of the window', () => {
    const ip = 'test-window'
    for (let index = 0; index < 30; index += 1) allowAiRequest(ip, 1_000)
    expect(allowAiRequest(ip, 1_000).allowed).toBe(false)
    expect(allowAiRequest(ip, 61_000).allowed).toBe(true)
  })
})
