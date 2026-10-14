import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LibraryVideo } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { VideoLibrary } from './VideoLibrary'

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

const GROUP = { id: 'g1', name: 'Deutsch', categoryId: 'c1' }
const VIDEO = { id: 'v1', groupId: 'g1', kind: 'youtube', videoId: 'dQw4w9WgXcQ', title: 'Mein Video' }

let library: { groups: unknown[] }
let posts: { url: string; method: string }[]

function renderLibrary(onPlay: (video: LibraryVideo, categoryId: string) => void = () => {}) {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter>
        <VideoLibrary onPlay={onPlay} />
      </MemoryRouter>
    </Provider>,
  )
}

async function bodyOf(request: Request): Promise<unknown> {
  return JSON.parse(await request.text()) as unknown
}

function openFabMenu(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Add group or video' }))
}

async function expandGroup(): Promise<void> {
  const toggle = await screen.findByRole('button', { name: /videos of Deutsch/ })
  if (toggle.getAttribute('aria-expanded') === 'false') fireEvent.click(toggle)
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  localStorage.clear()
  library = { groups: [{ ...GROUP, videos: [VIDEO] }] }
  posts = []
  fetchMock.mockImplementation(async (input, init) => {
    const request = input instanceof Request ? input : new Request(String(input), init)
    const url = requestUrl(input)
    const method = init?.method ?? request.method
    if (method !== 'GET') {
      posts.push({ url: new URL(url).pathname, method })
      const body = await bodyOf(request).catch(() => ({}))
      if (url.includes('/api/videos/groups') && method === 'POST') {
        return jsonResponse({ group: { id: 'g2', categoryId: 'c2', ...(body as object) } }, 201)
      }
      if (url.includes('/api/videos/videos') && method === 'POST') {
        return jsonResponse({ video: { id: 'v9', ...(body as object) } }, 201)
      }
      return jsonResponse({ ok: true, group: GROUP, video: VIDEO })
    }
    if (url.includes('/api/videos/library')) return jsonResponse(library)
    if (url.includes('/api/captions/')) {
      return jsonResponse({
        videoId: 'aaaaaaaaaaa',
        title: 'YouTube Titel',
        track: { lang: 'de', kind: 'manual', cues: [] },
        cached: false,
      })
    }
    return jsonResponse({})
  })
})

describe('VideoLibrary', () => {
  it('lists groups collapsed with their counts', async () => {
    renderLibrary()

    expect(await screen.findByText('Deutsch')).toBeInTheDocument()
    expect(screen.getByText('1 video')).toBeInTheDocument()
    // Collapsed by default: the video shows after expanding.
    expect(screen.queryByText('Mein Video')).toBeNull()
    await expandGroup()
    expect(screen.getByText('Mein Video')).toBeInTheDocument()
  })

  it('collapses and expands groups', async () => {
    renderLibrary()

    const toggle = await screen.findByRole('button', { name: /videos of Deutsch/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Mein Video')).toBeInTheDocument()
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Mein Video')).toBeNull()
  })

  it('creates a group through the + button', async () => {
    renderLibrary()

    await screen.findByText('Deutsch')
    openFabMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add group' }))
    fireEvent.change(screen.getByLabelText('Group name'), { target: { value: 'Filme' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    await waitFor(() => {
      expect(posts.some((call) => call.url === '/api/videos/groups')).toBe(true)
    })
  })

  it('plays a video in the player tab', async () => {
    const onPlay = vi.fn()
    renderLibrary(onPlay)

    await expandGroup()
    await screen.findByText('Mein Video')
    fireEvent.click(screen.getByRole('button', { name: 'Play Mein Video' }))
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({ id: 'v1' }), 'c1')
  })

  it('saves a video with the YouTube title when no name is typed', async () => {
    renderLibrary()

    await screen.findByText('Deutsch')
    openFabMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add video' }))
    fireEvent.change(screen.getByLabelText('YouTube link'), {
      target: { value: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' },
    })
    fireEvent.change(screen.getByLabelText('Group'), { target: { value: 'g1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save video' }))

    await waitFor(() => {
      expect(posts.some((call) => call.url === '/api/videos/videos')).toBe(true)
    })
  })

  it('renames and removes a video', async () => {
    renderLibrary()

    await expandGroup()
    await screen.findByText('Mein Video')
    fireEvent.click(screen.getByRole('button', { name: 'Rename Mein Video' }))
    fireEvent.change(screen.getByLabelText('Video name'), { target: { value: 'Neuer Name' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save video name' }))

    await waitFor(() => {
      expect(posts.some((call) => call.url === '/api/videos/videos/v1' && call.method === 'PUT')).toBe(true)
    })

    fireEvent.click(screen.getByRole('button', { name: 'Remove Mein Video' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('stay')
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    await waitFor(() => {
      expect(
        posts.some((call) => call.url === '/api/videos/videos/v1' && call.method === 'DELETE'),
      ).toBe(true)
    })
  })

  it('deletes a group with confirmation', async () => {
    renderLibrary()

    await screen.findByText('Deutsch')
    fireEvent.click(screen.getByRole('button', { name: 'Delete group Deutsch' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('learned words stay in your library')
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(posts.some((call) => call.url === '/api/videos/groups/g1')).toBe(true)
    })
  })

  it('keeps the create forms behind the + button when the list fails to load', async () => {
    fetchMock.mockImplementation(async (input) => {
      if (requestUrl(input).includes('/api/videos/library')) {
        return jsonResponse({ error: 'nope' }, 500)
      }
      return jsonResponse({})
    })
    renderLibrary()

    expect(await screen.findByText('Your videos could not be loaded.')).toBeInTheDocument()
    openFabMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add group' }))
    expect(screen.getByLabelText('Group name')).toBeInTheDocument()
  })
})
