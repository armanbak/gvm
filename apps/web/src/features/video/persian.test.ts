import { describe, expect, it } from 'vitest'
import { persianErrorMessage } from './persian'

function failure(data: Record<string, unknown>, status = 429) {
  return { status, data }
}

describe('persianErrorMessage', () => {
  it('names the key slot that failed without exposing key material', () => {
    const message = persianErrorMessage(
      failure({
        error: 'Usage limit reached for this key/model.',
        code: 'quota',
        slot: { index: 2, count: 17, tried: [0, 1, 2] },
      }),
    )
    expect(message).toContain('Usage limit reached for this key/model.')
    expect(message).toContain('key 3 of 17')
    expect(message).toContain('tried keys 1, 2, 3')
    expect(message).not.toContain('AIza')
  })

  it('names the one key an instant lookup tried without repeating it', () => {
    const message = persianErrorMessage(
      failure({
        error: 'Usage limit reached for this key/model.',
        code: 'quota',
        slot: { index: 4, count: 17, tried: [4] },
      }),
    )
    expect(message).toContain('key 5 of 17')
    expect(message).not.toContain('tried keys')
  })

  it('discloses that every key was tried without claiming they are exhausted', () => {
    const tried = Array.from({ length: 17 }, (_, index) => index)
    const message = persianErrorMessage(
      failure({
        error: 'Usage limit reached for this key/model (requests per minute or day).',
        code: 'quota',
        slot: { index: 16, count: 17, tried },
      }),
    )
    expect(message).toContain('key 17 of 17')
    expect(message).toContain('all 17 keys tried')
    // A 429 can be a per-minute limit; the bubble must not add a permanent
    // "all keys/models exhausted" claim on top of the server message.
    expect(message).not.toMatch(/exhausted|cooling|no other key/i)
  })

  it('keeps the server message unchanged when there is no slot', () => {
    expect(
      persianErrorMessage(failure({ error: 'Gemini is having a problem on its side.' }, 502)),
    ).toBe('Gemini is having a problem on its side.')
  })

  it('keeps the local rate-limit wording free of slot noise', () => {
    const message = persianErrorMessage(
      failure({
        error: 'Too many AI requests.',
        code: 'rate_limited',
        retryAfterSeconds: 12,
        slot: { index: 0, count: 2, tried: [0] },
      }),
    )
    expect(message).toBe('Too many lookups — try again in 12s.')
  })
})
