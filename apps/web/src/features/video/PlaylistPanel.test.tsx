import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { PlaylistPanel } from './PlaylistPanel'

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

const PLAYLIST_ID = 'PL12345678901234567890123456789012'

function renderPanel(onPlay: (videoId: string, title: string) => void = () => {}) {
  const store = configureStore({
    reducer: {
      settings: settingsReducer,
      [apiSlice.reducerPath]: apiSlice.reducer,
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter>
        <PlaylistPanel playlistId={PLAYLIST_ID} onPlay={onPlay} />
      </MemoryRouter>
    </Provider>,
  )
  return store
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((input, init) => {
    const url = requestUrl(input)
    const method = (init as RequestInit | undefined)?.method ?? (input instanceof Request ? input.method : 'GET')
    if (url.includes('/api/videos/library')) {
      return Promise.resolve(
        jsonResponse({ groups: [{ id: 'g1', name: 'Deutsch', categoryId: 'c1', videos: [] }] }),
      )
    }
    if (url.includes('/api/playlists/') && url.endsWith('/import') && method === 'POST') {
      return Promise.resolve(jsonResponse({ added: 2, skipped: 0 }))
    }
    if (url.includes('/api/playlists') && method === 'POST') {
      return Promise.resolve(
        jsonResponse(
          { playlist: { id: 'sp1', playlistId: PLAYLIST_ID, title: 'Deutschkurs', groupId: 'g1' } },
          201,
        ),
      )
    }
    if (url.includes('/api/playlists')) {
      return Promise.resolve(jsonResponse({ playlists: [] }))
    }
    if (url.includes('/api/captions/playlist/')) {
      const parsed = new URL(url)
      if (parsed.searchParams.get('cursor') === 'TOKEN-1') {
        return Promise.resolve(
          jsonResponse({
            playlistId: PLAYLIST_ID,
            title: 'Deutschkurs',
            videos: [{ videoId: 'aaaaaaaaaaa', title: 'Zwei' }],
            nextCursor: null,
          }),
        )
      }
      return Promise.resolve(
        jsonResponse({
          playlistId: PLAYLIST_ID,
          title: 'Deutschkurs',
          videos: [{ videoId: 'dQw4w9WgXcQ', title: 'Eins' }],
          nextCursor: 'TOKEN-1',
        }),
      )
    }
    return Promise.resolve(jsonResponse({}))
  })
})

describe('PlaylistPanel', () => {
  it('lists the first page and appends more on demand', async () => {
    renderPanel()

    expect(await screen.findByText('Deutschkurs')).toBeInTheDocument()
    expect(screen.getByText('Eins')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Load more/ }))
    expect(await screen.findByText('Zwei')).toBeInTheDocument()
    // "Load more" disappears once the cursor is exhausted.
    expect(screen.queryByRole('button', { name: /Load more/ })).toBeNull()
  })

  it('plays a video on tap', async () => {
    const onPlay = vi.fn()
    renderPanel(onPlay)

    fireEvent.click(await screen.findByText('Eins'))
    expect(onPlay).toHaveBeenCalledWith('dQw4w9WgXcQ', 'Eins')
  })

  it('saves the playlist and imports the selection', async () => {
    renderPanel()

    await screen.findByText('Eins')
    // The import target needs the library groups to have loaded.
    await screen.findByRole('option', { name: 'Deutsch' })
    fireEvent.click(screen.getByLabelText('Select Eins'))
    const importButton = await screen.findByRole('button', { name: /Import 1 selected/ })
    await waitFor(() => expect(importButton).toBeEnabled())
    fireEvent.click(importButton)

    await waitFor(() => {
      const posts = fetchMock.mock.calls.filter(([input, init]) => {
        const request = input instanceof Request ? input : new Request(String(input), init)
        const method = (init as RequestInit | undefined)?.method ?? request.method
        return method === 'POST'
      })
      const urls = posts.map(([input]) => requestUrl(input))
      expect(urls).toContain('http://localhost/api/playlists')
      expect(urls).toContain('http://localhost/api/playlists/sp1/import')
    })
    expect(await screen.findByText(/Added 2 videos/)).toBeInTheDocument()
  })

  it('filters videos through the search box', async () => {
    renderPanel()

    await screen.findByText('Eins')
    fetchMock.mockClear()
    fireEvent.change(screen.getByLabelText('Search videos'), { target: { value: 'zwei' } })

    await waitFor(() => {
      const playlistCalls = fetchMock.mock.calls.filter(([input]) =>
        requestUrl(input).includes('/api/captions/playlist/'),
      )
      expect(playlistCalls.length).toBeGreaterThan(0)
      const last = playlistCalls[playlistCalls.length - 1]![0]
      expect(requestUrl(last)).toContain('q=zwei')
    })
  })
})
