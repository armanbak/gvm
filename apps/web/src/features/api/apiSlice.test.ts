import { configureStore } from '@reduxjs/toolkit'
import { DEFAULT_MODEL_ID } from '@wortschatz/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { knownInteractiveKeySlot } from '../ai/keyRotation'
import { apiSlice } from './apiSlice'

function makeStore() {
  return configureStore({
    reducer: { [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
}

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()

function respond(body: unknown, status = 200): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

/** The unit suite runs in node; give the storage-backed key affinity a map. */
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

/** RTK Query hands `fetch` a fully built Request, so read the url off it. */
function lastRequest() {
  const input = fetchMock.mock.calls.at(-1)![0]
  const request = input instanceof Request ? input : new Request(String(input))
  return { url: request.url, headers: request.headers }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('apiSlice list queries', () => {
  it('serialises filters and drops empty ones', async () => {
    fetchMock.mockImplementation(() => respond({ words: [], nextCursor: null }))
    const store = makeStore()

    await store.dispatch(apiSlice.endpoints.listWords.initiate({ type: 'verb', q: '' }))

    const { url } = lastRequest()
    expect(url).toContain('/api/words?')
    expect(url).toContain('type=verb')
    expect(url).not.toContain('undefined')
    expect(url).not.toContain('q=')
  })

  it('sends the CSRF header on every request', async () => {
    fetchMock.mockImplementation(() => respond({ words: [], nextCursor: null }))
    const store = makeStore()

    await store.dispatch(apiSlice.endpoints.listWords.initiate({}))
    expect(lastRequest().headers.get('X-Requested-With')).toBe('wortschatz')

    fetchMock.mockImplementation(() => respond({ ok: true }))
    await store.dispatch(
      apiSlice.endpoints.runWordAction.initiate({ action: 'markImportant', wordIds: ['w1'] }),
    )
    expect(lastRequest().headers.get('X-Requested-With')).toBe('wortschatz')
  })
})

describe('apiSlice account queries', () => {
  it('surfaces 401 as an error so the picker can take over', async () => {
    fetchMock.mockImplementation(() => respond({ error: 'Sign in to continue.' }, 401))
    const store = makeStore()

    const result = await store.dispatch(apiSlice.endpoints.getSession.initiate())
    expect((result.error as { status?: number } | undefined)?.status).toBe(401)
    expect(result.data).toBeUndefined()
  })

  it('returns the signed-in user on success', async () => {
    fetchMock.mockImplementation(() =>
      respond({ user: { id: 'u1', name: 'Demo', settings: { theme: 'dark' } } }),
    )
    const store = makeStore()

    const result = await store.dispatch(apiSlice.endpoints.getSession.initiate())
    expect(result.data?.user.id).toBe('u1')
  })
})

describe('apiSlice instant Persian', () => {
  it('rotates the Gemini key slot on every bubble request', async () => {
    fetchMock.mockImplementation(() => respond({ persian: 'سلام', persianNote: null }))
    const store = makeStore()

    const offsets: number[] = []
    for (let index = 0; index < 2; index += 1) {
      await store.dispatch(
        apiSlice.endpoints.generatePersianOnly.initiate({
          selection: 'Hallo',
          context: 'Hallo Welt',
        }),
      )
      const input = fetchMock.mock.calls.at(-1)![0]
      const request = input instanceof Request ? input : new Request(String(input))
      const body = (await request.json()) as { task?: string; keyOffset?: number }
      expect(body.task).toBe('persian_only')
      expect(typeof body.keyOffset).toBe('number')
      offsets.push(body.keyOffset!)
    }
    // Consecutive cold bubbles start on consecutive key slots, like bulk batches.
    expect(offsets[1]).toBe(offsets[0]! + 1)
  })

  it('reuses the slot that answered after an isolate is gone', async () => {
    fetchMock.mockImplementation(() =>
      respond({
        persian: 'سلام',
        persianNote: null,
        slot: { index: 4, count: 17, tried: [4] },
      }),
    )
    const store = makeStore()

    await store.dispatch(
      apiSlice.endpoints.generatePersianOnly.initiate({
        selection: 'Hallo',
        context: 'Hallo Welt',
        model: DEFAULT_MODEL_ID,
      }),
    )
    await vi.waitFor(() => expect(knownInteractiveKeySlot(DEFAULT_MODEL_ID)).toBe(4))

    fetchMock.mockClear()
    await store.dispatch(
      apiSlice.endpoints.generatePersianOnly.initiate({
        selection: 'Tschüss',
        context: 'Tschüss zusammen',
        model: DEFAULT_MODEL_ID,
      }),
    )
    const input = fetchMock.mock.calls.at(-1)![0]
    const request = input instanceof Request ? input : new Request(String(input))
    const body = (await request.json()) as { keyOffset?: number }
    expect(body.keyOffset).toBe(4)
  })
})

describe('apiSlice cache invalidation', () => {
  it('refetches the word list after a word is deleted', async () => {
    fetchMock.mockImplementation(() => respond({ words: [], nextCursor: null }))
    const store = makeStore()

    await store.dispatch(apiSlice.endpoints.listWords.initiate({}))
    expect(fetchMock).toHaveBeenCalledTimes(1)

    fetchMock.mockImplementation(() => respond({ ok: true }))
    await store.dispatch(apiSlice.endpoints.deleteWord.initiate('word-1'))

    // Deleting a word invalidates the Words tag, which queues a list refetch.
    await vi.waitFor(() => expect(fetchMock.mock.calls.length).toBe(3))
  })
})
