import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

afterEach(() => {
  cleanup()
  // Key-slot affinity and the Persian cache are per browser; reset them so one
  // component test cannot warm the next.
  localStorage.clear()
})

/**
 * Node 26 only exposes localStorage behind --localstorage-file, and jsdom does
 * not replace it here, so hand the tests an in-memory store. Real browsers keep
 * using their own.
 */
function installStorage(): void {
  if (typeof globalThis.localStorage !== 'undefined') return
  const data = new Map<string, string>()
  const storage: Storage = {
    get length() {
      return data.size
    },
    key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, String(value)),
    removeItem: (key) => void data.delete(key),
    clear: () => data.clear(),
  }
  vi.stubGlobal('localStorage', storage)
}

installStorage()

/**
 * jsdom installs its own AbortController while vitest keeps node's Request, and
 * undici rejects a foreign signal — every RTK Query call would throw. RTK builds
 * a Request per call, so drop the signal on the way in; nothing in these tests
 * cancels a request.
 */
function installLenientRequest(): void {
  const NodeRequest = globalThis.Request
  class TestRequest extends NodeRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      super(input, init ? { ...init, signal: undefined } : init)
    }
  }
  vi.stubGlobal('Request', TestRequest)
}

installLenientRequest()
