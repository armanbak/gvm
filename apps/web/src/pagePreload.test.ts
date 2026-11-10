import { describe, expect, it, vi } from 'vitest'
import {
  createPrefetcher,
  normalizePagePath,
  pageLoaders,
  prefetchIdlePages,
} from './pagePreload'

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

describe('createPrefetcher', () => {
  it('loads each path only once', () => {
    const load = vi.fn(async () => ({}))
    const prefetcher = createPrefetcher()
    prefetcher.prefetch({ '/watch': load }, '/watch')
    prefetcher.prefetch({ '/watch': load }, '/watch')
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('ignores paths without a loader', () => {
    const load = vi.fn(async () => ({}))
    const prefetcher = createPrefetcher()
    prefetcher.prefetch({ '/watch': load }, '/nowhere')
    expect(load).not.toHaveBeenCalled()
  })

  it('retries after a failed load instead of staying broken', async () => {
    const load = vi.fn(async () => {
      throw new Error('offline')
    })
    const prefetcher = createPrefetcher()
    prefetcher.prefetch({ '/watch': load }, '/watch')
    await flush()
    prefetcher.prefetch({ '/watch': load }, '/watch')
    await flush()
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('warms every loader exactly once', () => {
    const loads = { a: vi.fn(async () => ({})), b: vi.fn(async () => ({})) }
    const prefetcher = createPrefetcher()
    prefetcher.prefetchAll(loads)
    prefetcher.prefetchAll(loads)
    expect(loads.a).toHaveBeenCalledTimes(1)
    expect(loads.b).toHaveBeenCalledTimes(1)
  })
})

describe('normalizePagePath', () => {
  it('maps library sub-paths and the index to the library chunk', () => {
    expect(normalizePagePath('/')).toBe('/library')
    expect(normalizePagePath('/library')).toBe('/library')
    expect(normalizePagePath('/library/section/abc')).toBe('/library')
    expect(normalizePagePath('/library/category/abc')).toBe('/library')
  })

  it('strips query strings and keeps word editor paths together', () => {
    expect(normalizePagePath('/learn?tab=quiz')).toBe('/learn')
    expect(normalizePagePath('/words/new')).toBe('/words')
    expect(normalizePagePath('/words/abc')).toBe('/words')
    expect(normalizePagePath('/watch')).toBe('/watch')
    expect(normalizePagePath('/read/abc/2')).toBe('/read')
    expect(normalizePagePath('/settings')).toBe('/settings')
  })
})

describe('pageLoaders', () => {
  it('covers every destination in the bottom bar and sidebar', () => {
    expect(Object.keys(pageLoaders).sort()).toEqual(
      [
        '/categories',
        '/import',
        '/lab',
        '/learn',
        '/library',
        '/read',
        '/review',
        '/settings',
        '/watch',
        '/words',
      ].sort(),
    )
  })
})

describe('prefetchIdlePages', () => {
  it('is a no-op without a window', () => {
    expect(prefetchIdlePages()).toBeTypeOf('function')
  })
})
