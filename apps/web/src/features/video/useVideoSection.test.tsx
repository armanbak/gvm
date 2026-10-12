import { act, renderHook, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { useVideoSection } from './useVideoSection'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function requestUrl(input: FetchArgs[0]): string {
  return input instanceof Request ? input.url : String(input)
}

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  return JSON.parse(await request.text()) as Record<string, unknown>
}

function setupStore() {
  return configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
}

function wrapper(store: ReturnType<typeof setupStore>) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <Provider store={store}>{children}</Provider>
  }
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

describe('useVideoSection', () => {
  it('creates My Videos and the video section on first use', async () => {
    const calls: { method: string; path: string; body: unknown }[] = []
    fetchMock.mockImplementation(async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      const method = init?.method ?? request.method
      const url = requestUrl(input)
      if (method !== 'GET') {
        calls.push({ method, path: new URL(url).pathname, body: await bodyOf(request) })
        if (url.includes('/api/videos/groups')) {
          return jsonResponse({ group: { id: 'g1', name: 'My Videos', categoryId: 'c1' } }, 201)
        }
        return jsonResponse({ section: { id: 's1', name: 'Titel' } }, 201)
      }
      if (url.includes('/api/videos/library')) return jsonResponse({ groups: [] })
      if (url.includes('/api/sections')) return jsonResponse({ sections: [] })
      return jsonResponse({})
    })

    const { result } = renderHook(() => useVideoSection(), { wrapper: wrapper(setupStore()) })
    let dest: Awaited<ReturnType<typeof result.current.resolveVideoSection>> | undefined
    await act(async () => {
      dest = await result.current.resolveVideoSection({
        groupId: null,
        categoryId: null,
        title: 'Titel',
      })
    })

    expect(dest).toMatchObject({ sectionId: 's1', sectionName: 'Titel', groupId: 'g1' })
    expect(calls.map((call) => call.path)).toEqual(['/api/videos/groups', '/api/sections'])
    await waitFor(() => expect(result.current.resolving).toBe(false))
  })

  it('reuses the existing group and section without creating', async () => {
    const calls: string[] = []
    fetchMock.mockImplementation(async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      const method = init?.method ?? request.method
      const url = requestUrl(input)
      if (method !== 'GET') {
        calls.push(new URL(url).pathname)
        return jsonResponse({})
      }
      if (url.includes('/api/videos/library')) {
        return jsonResponse({
          groups: [{ id: 'g1', name: 'My Videos', categoryId: 'c1', videos: [] }],
        })
      }
      if (url.includes('/api/sections')) {
        return jsonResponse({ sections: [{ id: 's1', categoryId: 'c1', name: 'Titel' }] })
      }
      return jsonResponse({})
    })

    const { result } = renderHook(() => useVideoSection(), { wrapper: wrapper(setupStore()) })
    // The shelf is explicit, but the lists still back the lookup.
    await waitFor(() => {
      const urls = fetchMock.mock.calls.map((call) => requestUrl(call[0]))
      expect(urls.some((url) => url.includes('/api/videos/library'))).toBe(true)
      expect(urls.some((url) => url.includes('/api/sections'))).toBe(true)
    })
    let dest: Awaited<ReturnType<typeof result.current.resolveVideoSection>> | undefined
    // The list queries resolve a beat after they fire; retry until the store has them.
    await waitFor(async () => {
      dest = await result.current.resolveVideoSection({
        groupId: 'g9',
        categoryId: 'c1',
        title: 'Titel',
      })
      expect(dest).not.toBeNull()
    })

    expect(dest).toMatchObject({ sectionId: 's1', sectionName: 'Titel', groupId: 'g9' })
    expect(calls).toEqual([])
  })
})
