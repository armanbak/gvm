import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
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

const TRACK = {
  lang: 'de',
  kind: 'manual',
  cues: [
    { start: 1, end: 3, text: 'Hallo Welt' },
    { start: 4, end: 6, text: 'Ich fange morgen an' },
  ],
}

function requestUrl(input: FetchArgs[0]): string {
  return input instanceof Request ? input.url : String(input)
}

function renderPage(settingsOverride: Partial<Settings> = {}) {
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
  URL.createObjectURL = vi.fn(() => 'blob:mock-video') as unknown as typeof URL.createObjectURL
  URL.revokeObjectURL = vi.fn()
  fetchMock.mockImplementation((input) => {
    const url = requestUrl(input)
    if (url.includes('/api/captions/')) {
      return Promise.resolve(
        jsonResponse({ videoId: 'dQw4w9WgXcQ', title: 'Deutsch lernen', track: TRACK, cached: true }),
      )
    }
    return Promise.resolve(jsonResponse({}))
  })
})

describe('WatchPage', () => {
  /**
   * Radix activates a tab on pointer/mouse-down, not on click, so all three
   * have to be sent for a programmatic activation to look like a real press.
   */
  function openPlayer(): void {
    const trigger = screen.getByRole('tab', { name: 'Player' })
    fireEvent.pointerDown(trigger)
    fireEvent.mouseDown(trigger)
    fireEvent.click(trigger)
  }

  it('opens on My videos first with Player one tap away', () => {
    renderPage()

    expect(screen.getByRole('heading', { name: 'Watch' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'My videos' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    openPlayer()
    expect(screen.getByLabelText('YouTube link')).toBeInTheDocument()
    expect(screen.getByText('No video yet')).toBeInTheDocument()
  })

  it('starts with an empty state and source controls', () => {
    renderPage()
    openPlayer()

    expect(screen.getByRole('heading', { name: 'Watch' })).toBeInTheDocument()
    expect(screen.getByLabelText('YouTube link')).toBeInTheDocument()
    expect(screen.getByText('No video yet')).toBeInTheDocument()
  })

  it('rejects links that are not YouTube urls', () => {
    renderPage()
    openPlayer()

    fireEvent.change(screen.getByLabelText('YouTube link'), { target: { value: 'hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Load video' }))

    expect(screen.getByRole('alert')).toHaveTextContent('not look like a YouTube link')
  })

  it('loads a player facade for a YouTube video', async () => {
    renderPage()
    openPlayer()

    fireEvent.change(screen.getByLabelText('YouTube link'), {
      target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Load video' }))

    expect(await screen.findByRole('button', { name: 'Load the YouTube player' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Deutsch lernen' })).toBeInTheDocument()
  })

  it('overlays YouTube subtitles on the video when that mode is set', async () => {
    renderPage()
    openPlayer()

    fireEvent.change(screen.getByLabelText('YouTube link'), {
      target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Load video' }))

    expect(await screen.findByRole('heading', { name: 'Deutsch lernen' })).toBeInTheDocument()
    // Overlay mode: no lines list below the player (it used to always show).
    expect(screen.queryByRole('list', { name: 'Subtitles' })).toBeNull()
  })

  it('falls back to pasted subtitles when fetching fails', async () => {    fetchMock.mockImplementation(async (input) => {
      const url = requestUrl(input)
      if (url.includes('/api/captions/')) {
        return jsonResponse({ error: 'YouTube asked our servers for a sign-in check.', code: 'bot_check' }, 502)
      }
      return jsonResponse({})
    })
    renderPage()
    openPlayer()

    fireEvent.change(screen.getByLabelText('YouTube link'), {
      target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Load video' }))

    expect(await screen.findByText('The subtitles could not be loaded.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Paste subtitles instead' }))
    fireEvent.change(screen.getByLabelText('Subtitles (.vtt or .srt text)'), {
      target: { value: 'WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHallo Welt' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Use pasted subtitles' }))

    expect(await screen.findByRole('heading', { name: 'Pasted subtitles' })).toBeInTheDocument()
  })

  it('needs a subtitle file next to the uploaded video', () => {
    renderPage()
    openPlayer()

    const video = new File(['bytes'], 'clip.mp4', { type: 'video/mp4' })
    fireEvent.change(screen.getByLabelText('Video file'), { target: { files: [video] } })
    fireEvent.change(screen.getByLabelText('Subtitle file (.vtt/.srt)'), {
      target: { files: [] },
    })

    expect(screen.getByRole('alert')).toHaveTextContent('subtitle file')
  })

  it('plays an uploaded video with its subtitles', async () => {
    renderPage()
    openPlayer()

    const video = new File(['bytes'], 'clip.mp4', { type: 'video/mp4' })
    fireEvent.change(screen.getByLabelText('Video file'), { target: { files: [video] } })
    const subtitles = new File(
      ['WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHallo Welt'],
      'clip.vtt',
      { type: 'text/vtt' },
    )
    fireEvent.change(screen.getByLabelText('Subtitle file (.vtt/.srt)'), {
      target: { files: [subtitles] },
    })

    await waitFor(() => {
      expect(document.querySelector('video')).toBeInTheDocument()
    })
    expect(await screen.findByRole('heading', { name: 'clip.mp4' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load the YouTube player' })).toBeNull()
  })

  it('queues a tapped word from the upload', async () => {
    const store = renderPage({ subtitleMode: 'lines' })
    openPlayer()

    const video = new File(['bytes'], 'clip.mp4', { type: 'video/mp4' })
    fireEvent.change(screen.getByLabelText('Video file'), { target: { files: [video] } })
    const subtitles = new File(
      ['WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHallo Welt'],
      'clip.vtt',
      { type: 'text/vtt' },
    )
    fireEvent.change(screen.getByLabelText('Subtitle file (.vtt/.srt)'), {
      target: { files: [subtitles] },
    })
    await waitFor(() => {
      expect(document.querySelector('video')).toBeInTheDocument()
    })

    // Uploads render lines below the player; tapping queues the word.
    fireEvent.keyDown(screen.getByRole('button', { name: 'Look up Hallo' }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Add to queue' }))
    expect(store.getState().videoQueue.map((entry) => entry.surface)).toEqual(['Hallo'])
    expect(await screen.findByText('Queue')).toBeInTheDocument()
  })

  it('pauses the upload while a bubble is open and resumes on close', async () => {
    renderPage({ subtitleMode: 'lines', subtitleTap: 'persian' })
    openPlayer()

    const video = new File(['bytes'], 'clip.mp4', { type: 'video/mp4' })
    fireEvent.change(screen.getByLabelText('Video file'), { target: { files: [video] } })
    const subtitles = new File(
      ['WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHallo Welt'],
      'clip.vtt',
      { type: 'text/vtt' },
    )
    fireEvent.change(screen.getByLabelText('Subtitle file (.vtt/.srt)'), {
      target: { files: [subtitles] },
    })
    await waitFor(() => {
      expect(document.querySelector('video')).toBeInTheDocument()
    })

    const pauseSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'pause')
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Show Persian meaning of Hallo' }))
      expect(
        await screen.findByRole('dialog', { name: 'Persian meaning of Hallo' }),
      ).toBeInTheDocument()
      expect(pauseSpy).toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: 'Close meaning' }))
      expect(screen.queryByRole('dialog')).toBeNull()
    } finally {
      pauseSpy.mockRestore()
    }
  })

  it('respects the subtitle-lines setting for YouTube videos', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = requestUrl(input)
      if (url.includes('/api/captions/')) {
        return jsonResponse({
          videoId: 'dQw4w9WgXcQ',
          title: 'Deutsch lernen',
          track: {
            lang: 'de',
            kind: 'manual',
            cues: [
              { start: 1, end: 2, text: 'Eins hier' },
              { start: 3, end: 4, text: 'Zwei hier' },
              { start: 5, end: 6, text: 'Drei hier' },
              { start: 7, end: 8, text: 'Vier hier' },
              { start: 9, end: 10, text: 'Fünf hier' },
            ],
          },
          cached: true,
        })
      }
      return jsonResponse({})
    })
    // Default settings show 3 lines: only the first three cues render.
    renderPage({ subtitleMode: 'lines' })
    openPlayer()

    fireEvent.change(screen.getByLabelText('YouTube link'), {
      target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Load video' }))

    expect(await screen.findByRole('button', { name: 'Look up Eins' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Look up Drei' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Look up Vier' })).toBeNull()
  })

  it('follows the player-reported time instead of its own clock', async () => {
    // The IFrame API mock below is the player's clock: polls read from it.
    const current = { value: 0 }
    const seekTo = vi.fn((seconds: number) => {
      current.value = seconds
    })
    Object.defineProperty(window, 'YT', {
      value: {
        Player: vi.fn(function (
          this: unknown,
          _element: HTMLIFrameElement,
          _options: unknown,
        ) {
          return {
            getCurrentTime: () => current.value,
            seekTo,
            loadVideoById: vi.fn(),
            destroy: vi.fn(),
          }
        }),
        PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0 },
      },
      configurable: true,
      writable: true,
    })
    try {
      fetchMock.mockImplementation(async (input) => {
        const url = requestUrl(input)
        if (url.includes('/api/captions/')) {
          return jsonResponse({
            videoId: 'dQw4w9WgXcQ',
            title: 'Deutsch lernen',
            track: {
              lang: 'de',
              kind: 'manual',
            cues: [
              { start: 1, end: 2, text: 'Eins hier' },
              { start: 11, end: 12, text: 'Zwei hier' },
              { start: 21, end: 22, text: 'Drei hier' },
              { start: 31, end: 32, text: 'Vier hier' },
              { start: 41, end: 42, text: 'Fünf hier' },
            ],
            },
            cached: true,
          })
        }
        return jsonResponse({})
      })
      renderPage({ subtitleMode: 'lines' })
      openPlayer()

      fireEvent.change(screen.getByLabelText('YouTube link'), {
        target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Load video' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Load the YouTube player' }))
      expect(await screen.findByRole('button', { name: 'Look up Eins' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Look up Vier' })).toBeNull()

      // Player advances to 31.5s: the poll picks it up, no wall-clock wait.
      await act(async () => {
        current.value = 31.5
        await new Promise((resolve) => setTimeout(resolve, 300))
      })
      expect(await screen.findByRole('button', { name: 'Look up Vier' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Look up Eins' })).toBeNull()

      // Pausing freezes the clock: subtitles stay put while time passes.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 300))
      })
      expect(screen.getByRole('button', { name: 'Look up Vier' })).toBeInTheDocument()

      // Cue taps seek through the player API, not a frame reload.
      fireEvent.click(screen.getByRole('button', { name: 'Look up Drei' }).closest('li')!)
      await waitFor(() => expect(seekTo).toHaveBeenCalledWith(21.01, true))
      expect(await screen.findByRole('button', { name: 'Look up Drei' })).toBeInTheDocument()
    } finally {
      delete window.YT
    }
  })
})
