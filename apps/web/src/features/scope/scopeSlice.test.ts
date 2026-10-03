import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearScope,
  libraryPathForScope,
  persistScope,
  scopeReducer,
  setScope,
} from './scopeSlice'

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

describe('scopeSlice', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('starts with all words and switches scope', () => {
    const initial = scopeReducer(undefined, { type: '@@init' })
    expect(initial).toEqual({ scope: 'all' })

    const next = scopeReducer(initial, setScope({ scope: 'section', id: 's1' }))
    expect(next).toEqual({ scope: 'section', id: 's1' })

    expect(scopeReducer(next, clearScope())).toEqual({ scope: 'all' })
  })

  it('round-trips through localStorage and rejects garbage', async () => {
    persistScope({ scope: 'category', id: 'c9' })
    expect(JSON.parse(localStorage.getItem('wortschatz.scope.v1') as string)).toEqual({
      scope: 'category',
      id: 'c9',
    })

    localStorage.setItem('wortschatz.scope.v1', '{"scope":"section"}')
    vi.resetModules()
    const { scopeReducer: fresh } = await import('./scopeSlice')
    expect(fresh(undefined, { type: '@@init' })).toEqual({ scope: 'all' })
  })

  it('maps the scope to its library path', () => {
    expect(libraryPathForScope({ scope: 'all' })).toBe('/library')
    expect(libraryPathForScope({ scope: 'category', id: 'c1' })).toBe('/library/category/c1')
    expect(libraryPathForScope({ scope: 'section', id: 's1' })).toBe('/library/section/s1')
    expect(libraryPathForScope({ scope: 'section' })).toBe('/library')
  })
})
