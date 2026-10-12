import { act, renderHook, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StoredWord } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { useWordPages } from './useWordPages'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

function makeWord(index: number): StoredWord {
  return {
    id: `w${index}`,
    type: 'noun',
    lemma: `Wort${index}`,
    cefrLevel: 'A1',
    isImportant: false,
    knownStatus: 'unknown',
    notes: null,
    details: { article: 'der', plural: `Worte${index}`, genitive: null },
    meanings: [
      {
        persian: 'واژه',
        germanExplanation: 'Ein Wort.',
        persianNote: null,
        preposition: null,
        prepositionCase: null,
        isMain: true,
        similarWords: [],
        examples: [{ german: 'Ein Satz.' }, { german: 'Noch ein Satz.' }],
      },
    ],
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    sectionIds: [],
  }
}

const ALL = Array.from({ length: 25 }, (_, i) => makeWord(i))

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function pageResponse(url: string): Response {
  const params = new URL(url).searchParams
  const limit = Number(params.get('limit') ?? 10)
  const offset = Number(params.get('cursor') ?? 0)
  const slice = ALL.slice(offset, offset + limit)
  const end = offset + slice.length
  return jsonResponse({ words: slice, nextCursor: end < ALL.length ? String(end) : null })
}

function requestUrl(input: FetchArgs[0]): string {
  return input instanceof Request ? input.url : String(input)
}

function wrapper(store: ReturnType<typeof configureStore>) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <Provider store={store}>{children}</Provider>
  }
}

function setupStore() {
  return configureStore({
    reducer: { [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((input) => Promise.resolve(pageResponse(requestUrl(input))))
})

describe('useWordPages', () => {
  it('requests ten words per page for the library', async () => {
    const { result } = renderHook(() => useWordPages({}, 10), { wrapper: wrapper(setupStore()) })

    await waitFor(() => expect(result.current.words).toHaveLength(10))
    const limits = fetchMock.mock.calls.map((call) => new URL(requestUrl(call[0])).searchParams.get('limit'))
    expect(limits[0]).toBe('10')
    expect(result.current.hasMore).toBe(true)
  })

  it('appends the next page on load more', async () => {
    const { result } = renderHook(() => useWordPages({}, 10), { wrapper: wrapper(setupStore()) })

    await waitFor(() => expect(result.current.words).toHaveLength(10))
    result.current.loadMore()
    await waitFor(() => expect(result.current.words).toHaveLength(20))
    expect(result.current.words.map((word) => word.id)).toEqual(ALL.slice(0, 20).map((w) => w.id))
  })

  it('patches words in place without losing the loaded pages', async () => {
    const { result } = renderHook(() => useWordPages({}, 10), { wrapper: wrapper(setupStore()) })

    await waitFor(() => expect(result.current.words).toHaveLength(10))
    result.current.loadMore()
    await waitFor(() => expect(result.current.words).toHaveLength(20))

    act(() => {
      result.current.patchWords(['w15'], (word) => ({ ...word, isImportant: true }))
    })
    // Still on page two: same twenty words, the starred one patched.
    expect(result.current.words).toHaveLength(20)
    expect(result.current.words.map((word) => word.id)).toEqual(ALL.slice(0, 20).map((w) => w.id))
    expect(result.current.words.find((word) => word.id === 'w15')?.isImportant).toBe(true)
    expect(result.current.hasMore).toBe(true)
  })

  it('removes words in place without going back to the first page', async () => {
    const { result } = renderHook(() => useWordPages({}, 10), { wrapper: wrapper(setupStore()) })

    await waitFor(() => expect(result.current.words).toHaveLength(10))
    result.current.loadMore()
    await waitFor(() => expect(result.current.words).toHaveLength(20))

    act(() => {
      result.current.removeWords(['w5'])
    })
    expect(result.current.words).toHaveLength(19)
    expect(result.current.words.some((word) => word.id === 'w5')).toBe(false)
    expect(result.current.hasMore).toBe(true)

    // Loading more still continues from the kept cursor, without duplicates.
    result.current.loadMore()
    await waitFor(() => expect(result.current.words).toHaveLength(24))
    expect(result.current.words.some((word) => word.id === 'w5')).toBe(false)
    expect(new Set(result.current.words.map((word) => word.id)).size).toBe(24)
  })

  it('drains every page on loadAll and ends the pager', async () => {
    const { result } = renderHook(() => useWordPages({}, 10), { wrapper: wrapper(setupStore()) })

    await waitFor(() => expect(result.current.words).toHaveLength(10))
    const outcome = await act(async () => await result.current.loadAll())
    expect(outcome.cancelled).toBe(false)
    expect(outcome.truncated).toBe(false)
    expect(outcome.words).toHaveLength(25)
    expect(outcome.words.map((word) => word.id)).toEqual(ALL.map((word) => word.id))
    expect(result.current.words).toHaveLength(25)
    expect(result.current.hasMore).toBe(false)
    expect(result.current.isLoadingAll).toBe(false)
    // The drain pages big instead of repeating the display size.
    const limits = fetchMock.mock.calls.map((call) => new URL(requestUrl(call[0])).searchParams.get('limit'))
    expect(limits).toContain('200')
  })

  it('lets a failed drain throw so the caller can report it', async () => {
    fetchMock.mockImplementation((input) => {
      const url = requestUrl(input)
      if (new URL(url).searchParams.get('limit') === '200') {
        return Promise.resolve(jsonResponse({ error: 'nope' }, 500))
      }
      return Promise.resolve(pageResponse(url))
    })
    const { result } = renderHook(() => useWordPages({}, 10), { wrapper: wrapper(setupStore()) })

    await waitFor(() => expect(result.current.words).toHaveLength(10))
    await expect(result.current.loadAll()).rejects.toBeDefined()
    expect(result.current.isLoadingAll).toBe(false)
    // The displayed page is untouched by the failed drain.
    expect(result.current.words).toHaveLength(10)
  })

  it('drops a loadAll that a filter change supersedes', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    fetchMock.mockImplementation((input) => {
      const url = requestUrl(input)
      if (new URL(url).searchParams.get('limit') === '200') return gate.then(() => pageResponse(url))
      return Promise.resolve(pageResponse(url))
    })
    const { result, rerender } = renderHook(({ base }) => useWordPages(base, 10), {
      wrapper: wrapper(setupStore()),
      initialProps: { base: {} },
    })

    await waitFor(() => expect(result.current.words).toHaveLength(10))
    let outcome: Awaited<ReturnType<typeof result.current.loadAll>> | null = null
    const pending = (async () => {
      outcome = await result.current.loadAll()
    })()
    await waitFor(() => expect(result.current.isLoadingAll).toBe(true))

    // New filters while the drain is still flying: the old pages must not merge.
    rerender({ base: { q: 'zzz' } })
    release()
    await pending
    expect(outcome).toMatchObject({ cancelled: true })
    await waitFor(() => expect(result.current.isLoadingAll).toBe(false))
  })
})
