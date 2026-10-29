import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cachedAiRequest, clearAiRequestCache } from './aiCache'

describe('cachedAiRequest', () => {
  beforeEach(() => {
    clearAiRequestCache()
  })

  it('shares one in-flight call per key', async () => {
    let release: (value: string) => void = () => {}
    const work = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          release = resolve
        }),
    )
    const first = cachedAiRequest('same', work, () => true)
    const second = cachedAiRequest('same', work, () => true)
    expect(work).toHaveBeenCalledTimes(1)
    release('answer')
    await expect(first).resolves.toBe('answer')
    await expect(second).resolves.toBe('answer')
  })

  it('caches successful values and respects the keep predicate', async () => {
    const work = vi.fn(async () => 'answer')
    await expect(cachedAiRequest('cached', work, () => true)).resolves.toBe('answer')
    await expect(cachedAiRequest('cached', work, () => true)).resolves.toBe('answer')
    expect(work).toHaveBeenCalledTimes(1)

    const failed = vi.fn(async () => 'empty')
    await cachedAiRequest('not-cached', failed, () => false)
    await cachedAiRequest('not-cached', failed, () => false)
    expect(failed).toHaveBeenCalledTimes(2)
  })

  it('does not pin a rejected promise', async () => {
    const work = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce('recovered')
    await expect(cachedAiRequest('retry', work, () => true)).rejects.toThrow('boom')
    await expect(cachedAiRequest('retry', work, () => true)).resolves.toBe('recovered')
    expect(work).toHaveBeenCalledTimes(2)
  })
})
