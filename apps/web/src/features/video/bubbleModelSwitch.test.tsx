import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { clearPersianMemory } from './persianCache'
import { queueReducer } from './queueSlice'
import WatchPage from './WatchPage'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const VIDEO_ID = 'dQw4w9WgXcQ'

const TRACK = {
  lang: 'de',
  kind: 'manual',
  cues: [{ start: 1, end: 3, text: 'Hallo Welt' }],
}

function requestUrl(input: FetchArgs[0]): string {
  return input instanceof Request ? input.url : String(input)
}

function defaultFetch(input: FetchArgs[0]): Promise<Response> {
  const url = requestUrl(input)
  if (url.includes('/api/captions/')) {
    return Promise.resolve(
      jsonResponse({
        videoId: VIDEO_ID,
        title: 'Deutsch lernen',
        track: TRACK,
        meta: null,
        cached: true,
      }),
    )
  }
  if (url.includes('/api/youtube/home')) {
    return Promise.resolve(
      jsonResponse({
        history: [],
        followed: [],
        feed: [],
        discover: [],
        starterTotal: 0,
        followingCount: 0,
      }),
    )
  }
  if (url.includes('/api/youtube/channels')) return Promise.resolve(jsonResponse({ channels: [] }))
  if (url.includes('/api/youtube/search'))
    return Promise.resolve(jsonResponse({ results: [], nextCursor: null }))
  if (url.includes('/api/youtube/related/')) return Promise.resolve(jsonResponse({ videos: [] }))
  if (url.includes('/api/playlists')) return Promise.resolve(jsonResponse({ playlists: [] }))
  if (url.includes('/api/videos/library')) return Promise.resolve(jsonResponse({ groups: [] }))
  return Promise.resolve(jsonResponse({}))
}

function renderPage(settingsOverride = {}) {
  const store = configureStore({
    reducer: {
      settings: settingsReducer,
      videoQueue: queueReducer,
      [apiSlice.reducerPath]: apiSlice.reducer,
    },
    preloadedState: {
      settings: { ...DEFAULT_SETTINGS, ...settingsOverride },
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/watch']}>
        <WatchPage />
      </MemoryRouter>
    </Provider>,
  )
  return store
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  localStorage.clear()
  clearPersianMemory()
  URL.createObjectURL = vi.fn(() => 'blob:mock-video') as unknown as typeof URL.createObjectURL
  URL.revokeObjectURL = vi.fn()
  fetchMock.mockImplementation((input) => defaultFetch(input))
})

describe('bubble model switch', () => {
  it('retries an open quota error with the newly selected model', async () => {
    const models: string[] = []
    fetchMock.mockImplementation(async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      const url = requestUrl(input)
      if (url.includes('/api/ai') && request.method === 'POST') {
        const body = (await request.clone().json()) as { task?: string; model?: string }
        models.push(body.model ?? '')
        if (body.task === 'persian_only') {
          if (body.model === 'gemini-3.5-flash-lite') {
            return jsonResponse(
              {
                error: 'Usage limit reached for this key/model (requests per minute or day).',
                code: 'quota',
              },
              429,
            )
          }
          return jsonResponse({ persian: 'سلام', persianNote: null })
        }
        return jsonResponse({ words: [] })
      }
      return defaultFetch(input)
    })

    const store = renderPage({ subtitleMode: 'lines', subtitleTap: 'persian_only' })
    const nav = screen.getByRole('navigation', { name: 'Watch sections' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Player' }))
    fireEvent.change(screen.getByLabelText('YouTube link'), {
      target: { value: `https://www.youtube.com/watch?v=${VIDEO_ID}` },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Load video' }))
    expect(await screen.findByRole('heading', { name: 'Deutsch lernen' })).toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: 'Show Persian meaning of Hallo' }))
    expect(await screen.findByText(/Usage limit reached/)).toBeInTheDocument()

    const settingsButton = screen.getByRole('button', { name: 'Settings' })
    fireEvent.click(settingsButton)
    const dialog = await screen.findByRole('dialog', { name: 'Player settings' })
    const select = within(dialog).getByLabelText('Bubble translation model')
    fireEvent.change(select, { target: { value: 'gemini-3.8-flash' } })
    expect(store.getState().settings.bubbleModel).toBe('gemini-3.8-flash')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close player settings' }))

    // No Retry click: changing the model must re-ask on its own.
    expect(await screen.findByText('سلام')).toBeInTheDocument()
    expect(screen.queryByText(/Usage limit reached/)).toBeNull()
    expect(models).toEqual(['gemini-3.5-flash-lite', 'gemini-3.8-flash'])
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
  })
})
