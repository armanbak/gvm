import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_SETTINGS,
  STARTER_CHANNELS,
  YOUTUBE_CATEGORIES,
  type FollowedChannel,
  type Settings,
  type WatchHistoryItem,
  type YoutubeChannelPage,
  type YoutubeHome,
  type YoutubeVideoSummary,
} from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer, setShowStarterSuggestions } from '../settings/settingsSlice'
import { clearPersianMemory } from './persianCache'
import { readSubtitleOffset } from './subtitleOffset'
import { readPlayerSession } from './playerSession'
import { persianReady, queueReducer } from './queueSlice'
import WatchPage from './WatchPage'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const CHANNEL_ID = 'UC5NOEUbkLheQcaaRldYW5GA'
const VIDEO_ID = 'dQw4w9WgXcQ'
const KURZGESAGT = STARTER_CHANNELS.find(
  (channel) => channel.channelId === 'UCwRH985XgMYXQ6NxXDo8npw',
)!
const SCIENCE = YOUTUBE_CATEGORIES.find((category) => category.id === 'science')!

const TRACK = {
  lang: 'de',
  kind: 'manual',
  cues: [
    { start: 1, end: 3, text: 'Hallo Welt' },
    { start: 4, end: 6, text: 'Ich fange morgen an' },
  ],
}

const VIDEO: YoutubeVideoSummary = {
  videoId: VIDEO_ID,
  title: 'Deutsch lernen',
  channelId: CHANNEL_ID,
  channelTitle: 'tagesschau',
  channelAvatarUrl: 'https://yt3.googleusercontent.com/avatar.jpg',
  thumbnailUrl: `https://i.ytimg.com/vi/${VIDEO_ID}/hqdefault.jpg`,
  durationText: '5:12',
  durationSeconds: 312,
  viewCountText: '1.234 Aufrufe',
  publishedText: 'vor 2 Tagen',
  publishedAt: '2026-10-20T10:00:00.000Z',
}

const EMPTY_HOME: YoutubeHome = {
  history: [],
  followed: [],
  feed: [],
  discover: [],
  starterTotal: STARTER_CHANNELS.length,
  followingCount: 0,
}

const STARTER_HOME: YoutubeHome = {
  ...EMPTY_HOME,
  discover: [{ category: SCIENCE, channels: [KURZGESAGT] }],
}

const OTHER_CHANNEL = STARTER_CHANNELS.find(
  (channel) => channel.channelId !== KURZGESAGT.channelId,
)!

const FOLLOWED_KURZGESAGT: FollowedChannel = {
  ...KURZGESAGT,
  id: 'follow-1',
  createdAt: '2026-10-01T10:00:00.000Z',
}

const FOLLOWED_OTHER: FollowedChannel = {
  ...OTHER_CHANNEL,
  id: 'follow-2',
  createdAt: '2026-10-02T10:00:00.000Z',
}

const LATEST_SCIENCE: YoutubeVideoSummary = {
  ...VIDEO,
  videoId: 'science0001',
  title: 'Die neueste Wissenschaft',
  channelId: KURZGESAGT.channelId,
  channelTitle: KURZGESAGT.title,
  channelAvatarUrl: KURZGESAGT.avatarUrl,
}

const LATEST_OTHER: YoutubeVideoSummary = {
  ...VIDEO,
  videoId: 'other000001',
  title: 'Die neueste Nachricht',
  channelId: OTHER_CHANNEL.channelId,
  channelTitle: OTHER_CHANNEL.title,
  channelAvatarUrl: OTHER_CHANNEL.avatarUrl,
}

const FOLLOWED_HOME: YoutubeHome = {
  ...EMPTY_HOME,
  followed: [FOLLOWED_KURZGESAGT, FOLLOWED_OTHER],
  feed: [LATEST_SCIENCE, LATEST_OTHER],
  followingCount: 2,
}

const HISTORY_ITEM: WatchHistoryItem = {
  id: 'history-1',
  videoId: VIDEO_ID,
  title: 'Der Ursprung des Universums',
  channelId: KURZGESAGT.channelId,
  channelTitle: KURZGESAGT.title,
  thumbnailUrl: `https://i.ytimg.com/vi/${VIDEO_ID}/hqdefault.jpg`,
  durationText: '12:40',
  positionSeconds: 21,
  durationSeconds: 760,
  watchedAt: '2026-10-26T18:00:00.000Z',
}

const RELATED_VIDEO: YoutubeVideoSummary = {
  videoId: 'abcdefghijk',
  title: 'Kurzgesagt erklärt das Universum',
  channelId: KURZGESAGT.channelId,
  channelTitle: KURZGESAGT.title,
  channelAvatarUrl: KURZGESAGT.avatarUrl,
  thumbnailUrl: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
  durationText: '9:30',
  durationSeconds: 570,
  viewCountText: '890.000 Aufrufe',
  publishedText: 'vor 1 Woche',
  publishedAt: '2026-10-19T10:00:00.000Z',
}

const GROUP = {
  id: 'group-1',
  name: 'Wissenschaft',
  categoryId: 'category-1',
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
  videos: [],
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
        meta: {
          videoId: VIDEO_ID,
          title: 'Deutsch lernen',
          channelId: CHANNEL_ID,
          channelTitle: 'tagesschau',
          thumbnailUrl: VIDEO.thumbnailUrl,
          durationSeconds: 312,
          viewCount: 1234,
          description: 'Eine kurze Nachricht.',
          publishedAt: VIDEO.publishedAt,
        },
        cached: true,
      }),
    )
  }
  if (url.includes('/api/youtube/home')) return Promise.resolve(jsonResponse(EMPTY_HOME))
  if (url.includes('/api/youtube/channels')) return Promise.resolve(jsonResponse({ channels: [] }))
  if (url.includes('/api/youtube/search')) {
    return Promise.resolve(jsonResponse({ results: [], nextCursor: null }))
  }
  if (url.includes('/api/youtube/related/')) return Promise.resolve(jsonResponse({ videos: [] }))
  if (url.includes('/api/playlists')) return Promise.resolve(jsonResponse({ playlists: [] }))
  if (url.includes('/api/videos/library')) return Promise.resolve(jsonResponse({ groups: [] }))
  return Promise.resolve(jsonResponse({}))
}

function renderPage(settingsOverride: Partial<Settings> = {}, route = '/watch') {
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
      <MemoryRouter initialEntries={[route]}>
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

describe('WatchPage', () => {
  /** Section navigation is plain buttons now; the top Player shortcut does the same. */
  function openPlayer(): void {
    const nav = screen.getByRole('navigation', { name: 'Watch sections' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Player' }))
  }

  async function loadYoutubeVideo(): Promise<void> {
    fireEvent.change(screen.getByLabelText('YouTube link'), {
      target: { value: `https://www.youtube.com/watch?v=${VIDEO_ID}` },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Load video' }))
    expect(await screen.findByRole('heading', { name: 'Deutsch lernen' })).toBeInTheDocument()
  }

  it('opens on the home hub and reaches an empty player in one tap', async () => {
    renderPage()

    expect(screen.getByRole('heading', { name: 'Watch' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    // The home page goes straight to the feed: no hero explanation card.
    expect(
      screen.queryByRole('heading', { name: 'Watch, understand, and keep the words.' }),
    ).toBeNull()
    // The home view is a lazy chunk; allow for it to arrive under test load.
    expect(
      await screen.findByRole('heading', { name: 'Your home feed is waiting' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Open a video')).toBeNull()

    openPlayer()
    expect(screen.getByLabelText('YouTube link')).toBeInTheDocument()
    expect(screen.getByText('Open a video')).toBeInTheDocument()
    expect(screen.queryByText('No video yet')).toBeNull()
  })

  it('offers the starter pack without auto-following it', async () => {
    let followCalls = 0
    fetchMock.mockImplementation((input) => {
      const url = requestUrl(input)
      if (url.includes('/api/youtube/channels/follow-starter')) {
        followCalls += 1
        return Promise.resolve(jsonResponse({ channels: [], added: STARTER_CHANNELS.length }, 201))
      }
      if (url.includes('/api/youtube/home')) return Promise.resolve(jsonResponse(STARTER_HOME))
      return defaultFetch(input)
    })
    renderPage()

    // The home feed is reserved for selected channels: curated shelves live on
    // the Channels page, so a fresh account only sees the invitation.
    expect(
      await screen.findByRole('heading', { name: 'Your home feed is waiting' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Science' })).toBeNull()
    expect(screen.getByText(`${STARTER_CHANNELS.length} starting points`)).toBeInTheDocument()
    expect(followCalls).toBe(0)

    fireEvent.click(screen.getByRole('button', { name: 'Follow the starter pack' }))

    expect(await screen.findByText('The starter pack is now in your channels.')).toBeInTheDocument()
    await waitFor(() => expect(followCalls).toBe(1))
  })

  it('removes the starter suggestions for good and restores them from settings', async () => {
    const store = renderPage({}, '/watch?view=channels')

    expect(await screen.findByRole('heading', { name: 'Suggested for you' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove suggestions' }))

    expect(store.getState().settings.showStarterSuggestions).toBe(false)
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Suggested for you' })).toBeNull()
    })

    act(() => {
      store.dispatch(setShowStarterSuggestions(true))
    })
    expect(await screen.findByRole('heading', { name: 'Suggested for you' })).toBeInTheDocument()
  })

  it('keeps search available in the library and player views', () => {
    renderPage({}, '/watch?view=library')

    expect(screen.getByLabelText('Search YouTube')).toBeInTheDocument()
    openPlayer()
    expect(screen.getByLabelText('Search YouTube')).toBeInTheDocument()
  })

  it('hides an ignored suggested channel from the channels page', async () => {
    const store = renderPage({}, '/watch?view=channels')

    expect(await screen.findByRole('heading', { name: 'Suggested for you' })).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', {
        name: `Hide ${KURZGESAGT.title} from recommendations`,
      }),
    )

    expect(store.getState().settings.ignoredChannelIds).toContain(KURZGESAGT.channelId)
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: `Open ${KURZGESAGT.title}` })).toBeNull()
    })
  })

  it('always asks for one latest video per selected channel', async () => {
    const homeUrls: string[] = []
    fetchMock.mockImplementation((input) => {
      const url = requestUrl(input)
      if (url.includes('/api/youtube/channels')) {
        return Promise.resolve(jsonResponse({ channels: [FOLLOWED_KURZGESAGT, FOLLOWED_OTHER] }))
      }
      if (url.includes('/api/youtube/home')) {
        homeUrls.push(url)
        return Promise.resolve(jsonResponse(FOLLOWED_HOME))
      }
      return defaultFetch(input)
    })
    renderPage({ watchFeedChannelIds: [OTHER_CHANNEL.channelId] })

    expect(await screen.findByText(LATEST_OTHER.title)).toBeInTheDocument()
    expect(screen.queryByText(LATEST_SCIENCE.title)).toBeNull()
    expect(homeUrls[0]).toContain(`channels=${OTHER_CHANNEL.channelId}`)
    // There is no all-uploads mode to switch to any more.
    expect(screen.queryByRole('button', { name: 'All uploads' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'One per channel' })).toBeNull()
  })

  it('keeps only the picked channels in the latest feed', async () => {
    const homeUrls: string[] = []
    fetchMock.mockImplementation((input) => {
      const url = requestUrl(input)
      if (url.includes('/api/youtube/channels')) {
        return Promise.resolve(jsonResponse({ channels: [FOLLOWED_KURZGESAGT, FOLLOWED_OTHER] }))
      }
      if (url.includes('/api/youtube/home')) {
        homeUrls.push(url)
        return Promise.resolve(jsonResponse(FOLLOWED_HOME))
      }
      return defaultFetch(input)
    })
    const store = renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'All 2 channels' }))
    fireEvent.click(
      screen.getByRole('button', {
        name: `Hide latest video from ${KURZGESAGT.title}`,
      }),
    )

    // The picker stays open through the feed reload, so several channels can
    // be picked in one go.
    expect(
      screen.getByRole('button', { name: `Hide latest video from ${OTHER_CHANNEL.title}` }),
    ).toBeInTheDocument()
    expect(store.getState().settings.watchFeedChannelIds).toEqual([OTHER_CHANNEL.channelId])
    await waitFor(() => expect(homeUrls.at(-1)).toContain(`channels=${OTHER_CHANNEL.channelId}`))
    expect(await screen.findByText(LATEST_OTHER.title)).toBeInTheDocument()
    expect(screen.queryByText(LATEST_SCIENCE.title)).toBeNull()
  })

  it('deep-links into search and opens a result in the player', async () => {
    fetchMock.mockImplementation((input) => {
      const url = requestUrl(input)
      if (url.includes('/api/youtube/search')) {
        return Promise.resolve(
          jsonResponse({
            results: [{ kind: 'video', ...RELATED_VIDEO }],
            nextCursor: null,
          }),
        )
      }
      return defaultFetch(input)
    })
    renderPage({}, '/watch?view=search&q=Kurzgesagt')

    expect(await screen.findByRole('heading', { name: 'Kurzgesagt' })).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: `Play ${RELATED_VIDEO.title}` }))

    expect(await screen.findByRole('heading', { name: RELATED_VIDEO.title })).toBeInTheDocument()
    expect(screen.queryByText('Open a video')).toBeNull()
  })

  it('deep-links into a channel page with its public videos', async () => {
    const page: YoutubeChannelPage = {
      channel: {
        channelId: KURZGESAGT.channelId,
        title: KURZGESAGT.title,
        handle: KURZGESAGT.handle,
        avatarUrl: KURZGESAGT.avatarUrl,
        bannerUrl: KURZGESAGT.bannerUrl,
        description: KURZGESAGT.description,
        subscriberText: KURZGESAGT.subscriberText,
        category: KURZGESAGT.category,
      },
      followed: false,
      tab: 'videos',
      videos: [RELATED_VIDEO],
      playlists: [],
      nextCursor: null,
    }
    fetchMock.mockImplementation((input) => {
      const url = requestUrl(input)
      if (url.includes('/api/youtube/channel/')) return Promise.resolve(jsonResponse(page))
      return defaultFetch(input)
    })
    renderPage({}, `/watch?view=channel&id=${KURZGESAGT.channelId}`)

    expect(await screen.findByRole('heading', { name: KURZGESAGT.title })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: `Follow ${KURZGESAGT.title}` })).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: `Play ${RELATED_VIDEO.title}` }),
    ).toBeInTheDocument()
  })

  it('scopes the chosen player color theme to the player shell', async () => {
    renderPage({ playerTheme: 'midnight' }, `/watch?view=player&v=${VIDEO_ID}`)

    expect(await screen.findByRole('heading', { name: 'Deutsch lernen' })).toBeInTheDocument()
    expect(document.querySelector('[data-player-theme="midnight"]')).not.toBeNull()
    // The app theme is untouched; only the player shell carries the palette.
    expect(document.documentElement.dataset.theme).toBeUndefined()
  })

  it('opens related videos from the player shelf', async () => {
    fetchMock.mockImplementation((input) => {
      const url = requestUrl(input)
      if (url.includes('/api/youtube/related/')) {
        return Promise.resolve(jsonResponse({ videos: [RELATED_VIDEO] }))
      }
      return defaultFetch(input)
    })
    renderPage({}, `/watch?view=player&v=${VIDEO_ID}`)

    expect(await screen.findByRole('heading', { name: 'Deutsch lernen' })).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(RELATED_VIDEO.title) }))

    expect(await screen.findByRole('heading', { name: RELATED_VIDEO.title })).toBeInTheDocument()
  })

  it('saves the active video into a library group with its metadata', async () => {
    let savedBody: Record<string, unknown> | null = null
    fetchMock.mockImplementation(async (input, init) => {
      const url = requestUrl(input)
      if (url.includes('/api/videos/library')) {
        return jsonResponse({ groups: [GROUP] })
      }
      if (url.includes('/api/videos/videos')) {
        savedBody = (
          input instanceof Request ? await input.clone().json() : JSON.parse(String(init?.body))
        ) as Record<string, unknown>
        return jsonResponse({ video: { id: 'saved-1' } }, 201)
      }
      return defaultFetch(input)
    })
    renderPage()
    openPlayer()
    await loadYoutubeVideo()

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Save to library')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Video title')).toHaveValue('Deutsch lernen')
    const saveButton = within(dialog).getByRole('button', { name: 'Save video' })
    await waitFor(() => expect(saveButton).toBeEnabled())
    fireEvent.click(saveButton)

    await waitFor(() =>
      expect(savedBody).toMatchObject({
        groupId: GROUP.id,
        videoId: VIDEO_ID,
        title: 'Deutsch lernen',
        channelId: CHANNEL_ID,
      }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('resumes a server-synced history item from home', async () => {
    const current = { value: 0 }
    const seekTo = vi.fn((seconds: number) => {
      current.value = seconds
    })
    Object.defineProperty(window, 'YT', {
      value: {
        Player: vi.fn(function (
          this: unknown,
          _element: HTMLIFrameElement,
          options: { events?: { onReady?: () => void } },
        ) {
          const player = {
            getCurrentTime: () => current.value,
            seekTo,
            loadVideoById: vi.fn(),
            destroy: vi.fn(),
          }
          // Ready fires after the constructor returns and the component has
          // stored the player reference.
          window.setTimeout(() => options.events?.onReady?.(), 0)
          return player
        }),
        PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0 },
      },
      configurable: true,
      writable: true,
    })
    try {
      fetchMock.mockImplementation((input) => {
        const url = requestUrl(input)
        if (url.includes('/api/youtube/home')) {
          return Promise.resolve(
            jsonResponse({ ...EMPTY_HOME, history: [HISTORY_ITEM], followingCount: 1 }),
          )
        }
        return defaultFetch(input)
      })
      renderPage()

      expect(await screen.findByRole('heading', { name: 'Continue watching' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: `Play ${HISTORY_ITEM.title}` }))
      expect(await screen.findByRole('heading', { name: HISTORY_ITEM.title })).toBeInTheDocument()

      fireEvent.click(await screen.findByRole('button', { name: 'Load the YouTube player' }))
      await waitFor(() => expect(seekTo).toHaveBeenCalledWith(21, true))
    } finally {
      delete window.YT
    }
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
    await loadYoutubeVideo()

    expect(
      await screen.findByRole('button', { name: 'Load the YouTube player' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Deutsch lernen' })).toBeInTheDocument()
  })

  it('overlays YouTube subtitles on the video when that mode is set', async () => {
    renderPage()
    openPlayer()
    await loadYoutubeVideo()

    // Overlay mode: no lines list below the player (it used to always show).
    expect(screen.queryByRole('list', { name: 'Subtitles' })).toBeNull()
  })

  it('opens the full transcript and queues words from it', async () => {
    renderPage()
    openPlayer()
    await loadYoutubeVideo()

    fireEvent.click(screen.getByRole('button', { name: 'Transcript' }))
    expect(screen.getByRole('region', { name: 'Transcript' })).toBeInTheDocument()

    const word = screen.getByRole('button', { name: 'Queue fange' })
    fireEvent.click(word)
    expect(word).toHaveAttribute('data-queued', 'true')
  })

  it('keeps the video and uses pasted subtitles when captions fail', async () => {
    fetchMock.mockImplementation((input) => {
      const url = requestUrl(input)
      if (url.includes('/api/captions/')) {
        return Promise.resolve(
          jsonResponse(
            { error: 'YouTube asked our servers for a sign-in check.', code: 'bot_check' },
            502,
          ),
        )
      }
      return defaultFetch(input)
    })
    renderPage()
    openPlayer()

    fireEvent.change(screen.getByLabelText('YouTube link'), {
      target: { value: `https://www.youtube.com/watch?v=${VIDEO_ID}` },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Load video' }))

    expect(await screen.findByText('German subtitles are not available.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Paste subtitles instead' }))
    fireEvent.change(screen.getByLabelText('Subtitles (.vtt or .srt text)'), {
      target: { value: 'WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHallo Welt' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Use pasted subtitles' }))

    expect(await screen.findByText('Using your pasted subtitles')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'YouTube video' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Pasted subtitles' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Load the YouTube player' })).toBeInTheDocument()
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

  it('decodes a Windows-1252 subtitle file without destroying umlauts', async () => {
    renderPage({ subtitleMode: 'lines' })
    openPlayer()

    const video = new File(['bytes'], 'clip.mp4', { type: 'video/mp4' })
    fireEvent.change(screen.getByLabelText('Video file'), { target: { files: [video] } })
    // 'Grüße aus München' as Windows-1252 bytes (invalid as UTF-8).
    const latin1 = (s: string): Uint8Array<ArrayBuffer> =>
      new Uint8Array([...s].map((ch) => ch.charCodeAt(0)))
    const subtitles = new File(
      [latin1('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nGrüße aus München')],
      'clip.vtt',
      { type: 'text/vtt' },
    )
    fireEvent.change(screen.getByLabelText('Subtitle file (.vtt/.srt)'), {
      target: { files: [subtitles] },
    })
    expect(await screen.findByRole('heading', { name: 'clip.mp4' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Queue Grüße' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Queue München' })).toBeInTheDocument()
  })

  it('controls an uploaded file from the keyboard, but never while typing', async () => {
    sessionStorage.setItem(
      'wortschatz.playerSession.v1',
      JSON.stringify({ volume: 0.5, muted: false }),
    )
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
    expect(await screen.findByRole('heading', { name: 'clip.mp4' })).toBeInTheDocument()

    // jsdom never loads media metadata; give the element a duration the way
    // loadedmetadata would in a browser so the seek rail has somewhere to go.
    const element = document.querySelector('video') as HTMLVideoElement
    Object.defineProperty(element, 'duration', { get: () => 60, configurable: true })
    fireEvent.loadedMetadata(element)

    const playSpy = vi
      .spyOn(window.HTMLMediaElement.prototype, 'play')
      .mockImplementation(() => Promise.resolve())
    try {
      // Space toggles playback (through the direct toggle registration).
      fireEvent.keyDown(window, { key: ' ' })
      expect(playSpy).toHaveBeenCalledTimes(1)
      // Letters typed into the search field must not drive the player.
      fireEvent.keyDown(screen.getByLabelText('Search YouTube'), { key: 'k' })
      expect(playSpy).toHaveBeenCalledTimes(1)
      // ArrowRight seeks by the configured step (10s by default).
      fireEvent.keyDown(window, { key: 'ArrowRight' })
      expect(await screen.findByText('0:10')).toBeInTheDocument()
      // ArrowUp raises the session volume; M mutes.
      fireEvent.keyDown(window, { key: 'ArrowUp' })
      expect(readPlayerSession().volume).toBe(0.6)
      fireEvent.keyDown(window, { key: 'm' })
      expect(readPlayerSession().muted).toBe(true)
      // F enters fullscreen (pseudo fallback under jsdom); Escape leaves it.
      fireEvent.keyDown(window, { key: 'f' })
      expect(
        await screen.findByRole('button', { name: 'Exit fullscreen' }),
      ).toBeInTheDocument()
      fireEvent.keyDown(window, { key: 'Escape' })
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: 'Exit fullscreen' })).toBeNull(),
      )
    } finally {
      playSpy.mockRestore()
    }
  })

  it('drives an uploaded file with the shared player bar, not native controls', async () => {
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
    expect(await screen.findByRole('heading', { name: 'clip.mp4' })).toBeInTheDocument()

    const element = document.querySelector('video') as HTMLVideoElement
    // Same chrome as YouTube: no browser-default controls on the element…
    expect(element).not.toHaveAttribute('controls')
    // …and the shared transport strip carries play/pause and the seek rail.
    const playSpy = vi
      .spyOn(window.HTMLMediaElement.prototype, 'play')
      .mockImplementation(() => Promise.resolve())
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Play video' }))
      expect(playSpy).toHaveBeenCalled()
      fireEvent.play(element)
      expect(await screen.findByRole('button', { name: 'Pause video' })).toBeInTheDocument()
      expect(screen.getByRole('slider', { name: 'Seek video' })).toBeInTheDocument()
    } finally {
      playSpy.mockRestore()
    }
  })

  it('falls back to the plain file input when the advanced picker fails', async () => {
    renderPage()
    openPlayer()

    const videoInput = screen.getByLabelText('Video file')
    const label = videoInput.closest('label') as HTMLElement
    const inputClick = vi.spyOn(videoInput, 'click').mockImplementation(() => {})
    vi.stubGlobal(
      'showOpenFilePicker',
      vi.fn().mockRejectedValue(new TypeError('Invalid type')),
    )
    try {
      fireEvent.click(label)
      // The advanced picker rejected (TypeError), so the plain input is
      // opened instead — exactly once — and picking a video never
      // dead-ends in browsers with a partial FS API.
      await waitFor(() => expect(inputClick).toHaveBeenCalledTimes(1))
      expect(screen.queryByRole('alert')).toBeNull()

      const video = new File(['bytes'], 'clip.mp4', { type: 'video/mp4' })
      fireEvent.change(videoInput, { target: { files: [video] } })
      expect(label).toHaveTextContent('clip.mp4')
    } finally {
      vi.stubGlobal('showOpenFilePicker', undefined)
      inputClick.mockRestore()
    }
  })

  it('does not reopen the plain input when the advanced picker is cancelled', async () => {
    renderPage()
    openPlayer()

    const videoInput = screen.getByLabelText('Video file')
    const label = videoInput.closest('label') as HTMLElement
    const inputClick = vi.spyOn(videoInput, 'click').mockImplementation(() => {})
    vi.stubGlobal(
      'showOpenFilePicker',
      vi.fn().mockRejectedValue(new DOMException('User cancelled', 'AbortError')),
    )
    try {
      fireEvent.click(label)
      // Let the rejection land: a cancel (AbortError DOMException, which is
      // not an Error subclass) must not reopen anything.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(inputClick).not.toHaveBeenCalled()
      expect(screen.queryByRole('alert')).toBeNull()
    } finally {
      vi.stubGlobal('showOpenFilePicker', undefined)
      inputClick.mockRestore()
    }
  })

  it('remembers a played local file and replays it with its subtitles after a reload', async () => {
    renderPage()
    openPlayer()

    const video = new File(['bytes'], 'clip.mp4', { type: 'video/mp4' })
    const subtitles = new File(
      ['WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHallo Welt'],
      'clip.vtt',
      { type: 'text/vtt' },
    )
    fireEvent.change(screen.getByLabelText('Video file'), { target: { files: [video] } })
    fireEvent.change(screen.getByLabelText('Subtitle file (.vtt/.srt)'), {
      target: { files: [subtitles] },
    })
    expect(await screen.findByRole('heading', { name: 'clip.mp4' })).toBeInTheDocument()

    // Only the memory is kept: file identity, parsed subtitles, no upload.
    const stored = JSON.parse(
      localStorage.getItem('wortschatz.localVideos.v1') ?? '[]',
    ) as { name: string; cues: { text: string }[] }[]
    expect(stored).toHaveLength(1)
    expect(stored[0]?.name).toBe('clip.mp4')
    expect(stored[0]?.cues[0]?.text).toBe('Hallo Welt')

    // A fresh mount stands in for a page reload.
    cleanup()
    renderPage()
    openPlayer()
    expect(screen.getByText('Remembered on this device')).toBeInTheDocument()

    // jsdom has no File System Access handle, so replay re-picks the file;
    // the remembered subtitles then come back with it.
    fireEvent.click(screen.getByRole('button', { name: 'Play clip.mp4' }))
    // The handle lookup resolves first; then the re-pick prompt is ready.
    expect(await screen.findByText(/Pick “clip\.mp4” again/)).toBeInTheDocument()
    const repicked = new File(['bytes'], 'clip.mp4', { type: 'video/mp4' })
    fireEvent.change(screen.getByLabelText('Remembered video file'), {
      target: { files: [repicked] },
    })
    await waitFor(() => {
      expect(document.querySelector('video')).toBeInTheDocument()
    })
    expect(await screen.findByRole('heading', { name: 'clip.mp4' })).toBeInTheDocument()
  })

  it('forgets a remembered local file on request', async () => {
    renderPage()
    openPlayer()

    const video = new File(['bytes'], 'clip.mp4', { type: 'video/mp4' })
    const subtitles = new File(
      ['WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHallo Welt'],
      'clip.vtt',
      { type: 'text/vtt' },
    )
    fireEvent.change(screen.getByLabelText('Video file'), { target: { files: [video] } })
    fireEvent.change(screen.getByLabelText('Subtitle file (.vtt/.srt)'), {
      target: { files: [subtitles] },
    })
    expect(await screen.findByRole('heading', { name: 'clip.mp4' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Open another file' }))
    expect(screen.getByRole('button', { name: 'Forget clip.mp4' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Forget clip.mp4' }))
    expect(screen.queryByRole('button', { name: 'Play clip.mp4' })).toBeNull()
    expect(localStorage.getItem('wortschatz.localVideos.v1')).toBe('[]')
  })

  it('shifts subtitles in both directions and remembers the offset', async () => {
    renderPage()
    openPlayer()

    const video = new File(['bytes'], 'clip.mp4', { type: 'video/mp4' })
    const subtitles = new File(
      ['WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHallo Welt'],
      'clip.vtt',
      { type: 'text/vtt' },
    )
    fireEvent.change(screen.getByLabelText('Video file'), { target: { files: [video] } })
    fireEvent.change(screen.getByLabelText('Subtitle file (.vtt/.srt)'), {
      target: { files: [subtitles] },
    })
    expect(await screen.findByRole('heading', { name: 'clip.mp4' })).toBeInTheDocument()

    const bar = document.querySelector('.watch-player-bar') as HTMLElement
    fireEvent.click(within(bar).getByRole('button', { name: 'Settings' }))
    const dialog = await screen.findByRole('dialog', { name: 'Player settings' })
    expect(within(dialog).getByText('Subtitle sync')).toBeInTheDocument()
    expect(within(dialog).getByText('0.0s')).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Shift subtitles 1 second later' }))
    expect(within(dialog).getByText('+1.0s')).toBeInTheDocument()
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Shift subtitles 0.1 seconds later' }),
    )
    expect(within(dialog).getByText('+1.1s')).toBeInTheDocument()
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Shift subtitles 1 second earlier' }),
    )
    // The readout span, not the identically labelled +0.1s button.
    expect(within(dialog).getByText('+0.1s', { selector: 'span' })).toBeInTheDocument()

    const videoKey = `local:clip.mp4:${video.size}:${video.lastModified}`
    expect(readSubtitleOffset(videoKey)).toBe(0.1)

    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset subtitle sync' }))
    expect(within(dialog).getByText('0.0s')).toBeInTheDocument()
    expect(readSubtitleOffset(videoKey)).toBe(0)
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
    fireEvent.click(screen.getByRole('button', { name: 'Queue Hallo' }))
    expect(store.getState().videoQueue.map((entry) => entry.surface)).toEqual(['Hallo'])
    expect(store.getState().videoQueue[0]?.cue).toBe('Hallo Welt')
    expect(await screen.findByText('Queue')).toBeInTheDocument()
  })

  it('removes a queued word on the next tap and adds it again after that', async () => {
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

    fireEvent.click(screen.getByRole('button', { name: 'Queue Hallo' }))
    expect(store.getState().videoQueue).toHaveLength(1)
    expect(
      screen.getAllByRole('button', { name: 'Remove Hallo from the queue' })[0]!.className,
    ).toContain('bg-accent')

    fireEvent.click(screen.getAllByRole('button', { name: 'Remove Hallo from the queue' })[0]!)
    expect(store.getState().videoQueue).toHaveLength(0)
    // The highlight disappears on the removal tap, without waiting for the
    // pointer to leave the word: no remaining background class.
    const unqueued = screen.getByRole('button', { name: 'Queue Hallo' })
    expect(unqueued.className).not.toContain('bg-accent')
    expect(unqueued.className).not.toContain('hover:bg')

    fireEvent.click(screen.getByRole('button', { name: 'Queue Hallo' }))
    expect(store.getState().videoQueue).toHaveLength(1)
    expect(store.getState().videoQueue[0]?.cue).toBe('Hallo Welt')
  })

  it('queues the tapped word and the recognised phrase separately', async () => {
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

    fireEvent.click(screen.getByRole('button', { name: 'Queue Hallo' }))
    const queued = store.getState().videoQueue[0]!
    act(() => {
      store.dispatch(
        persianReady({
          surface: 'Hallo',
          persian: 'سلام',
          lemma: 'Hallo Welt',
          sentence: queued.sentence,
        }),
      )
    })

    // The instant answer keeps the tapped word as its own row and adds the
    // recognised phrase next to it.
    expect(store.getState().videoQueue.map((entry) => entry.surface)).toEqual([
      'Hallo',
      'Hallo Welt',
    ])
    expect(
      screen.getAllByRole('button', { name: 'Remove Hallo from the queue' })[0],
    ).toHaveAttribute('data-queued', 'true')
    const welt = screen.getAllByRole('button', { name: 'Queue Welt' })[0]!
    expect(welt).toHaveAttribute('data-queued', 'true')

    // Tapping the second phrase word adds that word; the phrase is not
    // duplicated.
    fireEvent.click(welt)
    expect(store.getState().videoQueue.map((entry) => entry.surface)).toEqual([
      'Hallo',
      'Hallo Welt',
      'Welt',
    ])

    // Removing it again keeps the phrase because "Hallo" is still queued.
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove Welt from the queue' })[0]!)
    expect(store.getState().videoQueue.map((entry) => entry.surface)).toEqual([
      'Hallo',
      'Hallo Welt',
    ])

    // Removing the last constituent word removes the phrase row too.
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove Hallo from the queue' })[0]!)
    expect(store.getState().videoQueue).toHaveLength(0)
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

  it('does not add a word again when its lemma is already in the library', async () => {
    let created = 0
    fetchMock.mockImplementation(async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      const url = requestUrl(input)
      const method = init?.method ?? request.method
      if (url.includes('/api/ai') && method === 'POST') {
        const body = (await request.clone().json()) as { task?: string }
        if (body.task === 'persian_only') {
          return jsonResponse({ persian: 'سلام', persianNote: 'درود' })
        }
        return jsonResponse({
          words: [
            {
              lemma: 'Hallo',
              type: 'noun',
              cefrLevel: 'A1',
              details: { article: 'das', plural: 'Hallos' },
              meanings: [
                {
                  isMain: true,
                  persian: 'سلام',
                  persianNote: 'درود',
                  germanExplanation: 'Ein Gruß.',
                  examples: [{ de: 'Hallo Welt.' }, { de: 'Hallo, wie geht es dir?' }],
                },
              ],
            },
          ],
        })
      }
      if (url.includes('/api/import/existing')) {
        return jsonResponse({ words: [{ id: 'w1', key: 'noun|hallo|das', lemma: 'Hallo' }] })
      }
      if (url.endsWith('/api/words') && method === 'POST') {
        created += 1
        return jsonResponse({ word: {} }, 201)
      }
      return defaultFetch(input)
    })
    renderPage({ subtitleMode: 'lines', subtitleTap: 'persian_only' })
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

    fireEvent.click(await screen.findByRole('button', { name: 'Show Persian meaning of Hallo' }))
    const bubble = await screen.findByRole('dialog', { name: 'Persian meaning of Hallo' })
    fireEvent.click(within(bubble).getByRole('button', { name: 'Full meaning' }))
    expect(await screen.findByText('Explain the selection')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Save to library' }))

    expect(
      await screen.findByText('“Hallo” is already in your library, so it was not added again.'),
    ).toBeInTheDocument()
    expect(created).toBe(0)
  })

  it('respects the subtitle-lines setting for YouTube videos', async () => {
    fetchMock.mockImplementation((input) => {
      const url = requestUrl(input)
      if (url.includes('/api/captions/')) {
        return Promise.resolve(
          jsonResponse({
            videoId: VIDEO_ID,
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
          }),
        )
      }
      return defaultFetch(input)
    })
    // Default settings show 3 lines: only the first three cues render.
    renderPage({ subtitleMode: 'lines' })
    openPlayer()
    await loadYoutubeVideo()

    expect(await screen.findByRole('button', { name: 'Queue Eins' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Queue Drei' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Queue Vier' })).toBeNull()
  })

  it('shows playback controls and keeps lines visible in app fullscreen', async () => {
    fetchMock.mockImplementation((input) => {
      const url = requestUrl(input)
      if (url.includes('/api/captions/')) {
        return Promise.resolve(
          jsonResponse({
            videoId: VIDEO_ID,
            title: 'Deutsch lernen',
            track: {
              lang: 'de',
              kind: 'manual',
              cues: [{ start: 0, end: 4, text: 'Hallo Welt' }],
            },
            cached: true,
          }),
        )
      }
      return defaultFetch(input)
    })
    const store = renderPage({ subtitleMode: 'lines' })
    openPlayer()
    await loadYoutubeVideo()

    expect(await screen.findByRole('button', { name: 'Queue Hallo' })).toBeInTheDocument()
    const bar = document.querySelector('.watch-player-bar') as HTMLElement
    // The strip stays minimal: settings live in the sheet, not next to the video.
    expect(within(bar).queryByRole('combobox')).toBeNull()
    expect(within(bar).getByRole('button', { name: 'Settings' })).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: 'Fullscreen' })).toBeInTheDocument()
    // YouTube's native strip is hidden, so the bar carries play and seek.
    expect(within(bar).getByRole('button', { name: 'Play video' })).toBeInTheDocument()
    expect(within(bar).getByRole('slider', { name: 'Seek video' })).toBeInTheDocument()

    // jsdom has no Fullscreen API, so this exercises the fixed fallback while
    // still proving the active cue overlay stays rendered in lines mode.
    fireEvent.click(within(bar).getByRole('button', { name: 'Fullscreen' }))
    expect(await within(bar).findByRole('button', { name: 'Exit fullscreen' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Queue Hallo' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Subtitles' })).toBeNull()
    // Fullscreen keeps the overlay on the picture's 16:9 canvas, not the
    // bottom of a tall phone screen.
    expect(document.querySelector('[data-subtitle-canvas]')).toContainElement(
      document.querySelector('[data-subtitle-x]') as HTMLElement,
    )

    fireEvent.click(within(bar).getByRole('button', { name: 'Settings' }))
    const dialog = await screen.findByRole('dialog', { name: 'Player settings' })
    expect(within(dialog).getByLabelText('Subtitle type')).toHaveValue('lines')
    expect(within(dialog).getByLabelText('Word tap action')).toHaveValue('queue')
    const bubbleModel = within(dialog).getByLabelText('Bubble translation model')
    expect(bubbleModel).toHaveValue(DEFAULT_SETTINGS.bubbleModel)
    fireEvent.change(bubbleModel, { target: { value: 'gemini-3.8-flash' } })
    expect(bubbleModel).toHaveValue('gemini-3.8-flash')
    expect(store.getState().settings.bubbleModel).toBe('gemini-3.8-flash')
    expect(within(dialog).getByLabelText('Playback speed')).toHaveValue('1')
    expect(within(dialog).getByLabelText('Video quality')).toHaveValue('auto')
    expect(within(dialog).getByText('Subtitle lines')).toBeInTheDocument()
    expect(within(dialog).getByText('Show Persian text')).toBeInTheDocument()
    expect(within(dialog).queryByText('Queue limit')).toBeNull()
    expect(within(dialog).queryByText('Auto-fetch full meanings')).toBeNull()

    fireEvent.change(within(dialog).getByLabelText('Subtitle type'), {
      target: { value: 'overlay' },
    })
    fireEvent.change(within(dialog).getByLabelText('Word tap action'), {
      target: { value: 'persian_only' },
    })
    fireEvent.change(within(dialog).getByLabelText('Playback speed'), {
      target: { value: '1.5' },
    })
    expect(store.getState().settings.subtitleMode).toBe('overlay')
    expect(store.getState().settings.subtitleTap).toBe('persian_only')
    expect(within(dialog).getByLabelText('Playback speed')).toHaveValue('1.5')

    // On-video history is opt-in: one line until the reader asks for more.
    const overlayLines = within(dialog).getByLabelText('Lines on video')
    expect(overlayLines).toHaveValue('1')
    fireEvent.change(overlayLines, { target: { value: '3' } })
    expect(store.getState().settings.subtitleOverlayLines).toBe(3)

    // Placement settings apply to every video by default, so a size change
    // lands in the synced global layout rather than per-video storage.
    expect(
      within(dialog).getByText(/Use Move in the player bar to reposition it/),
    ).toBeInTheDocument()
    expect(within(dialog).queryByLabelText('Subtitle position')).toBeNull()
    const subtitleSize = within(dialog).getByLabelText('Subtitle size')
    expect(subtitleSize).toHaveValue('18')
    fireEvent.change(subtitleSize, { target: { value: '26' } })
    expect(subtitleSize).toHaveValue('26')
    expect(within(dialog).getByText('26px')).toBeInTheDocument()
    expect(document.querySelector('[data-subtitle-font-size="26"]')).not.toBeNull()
    expect(store.getState().settings.playerSubtitleLayout.fontSize).toBe(26)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close player settings' }))

    // On touch screens the grip is hidden until the reader starts moving.
    const liveBar = document.querySelector('.watch-player-bar') as HTMLElement
    const moveButton = within(liveBar).getByRole('button', { name: 'Move subtitles' })
    expect(moveButton).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(moveButton)
    expect(moveButton).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Drag subtitles' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resize subtitles' })).toBeInTheDocument()

    // In fullscreen the strip can be dismissed, leaving compact controls.
    fireEvent.click(within(liveBar).getByRole('button', { name: 'Hide player bar' }))
    expect(document.querySelector('.watch-player-bar')).toBeNull()
    expect(screen.getByRole('button', { name: 'Show player bar' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show player bar' }))
    expect(document.querySelector('.watch-player-bar')).not.toBeNull()
  })

  it('follows the player-reported time instead of its own clock', async () => {
    // The IFrame API mock below is the player's clock: polls read from it.
    const current = { value: 0 }
    const seekTo = vi.fn((seconds: number) => {
      current.value = seconds
    })
    Object.defineProperty(window, 'YT', {
      value: {
        Player: vi.fn(function (this: unknown, _element: HTMLIFrameElement, _options: unknown) {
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
      fetchMock.mockImplementation((input) => {
        const url = requestUrl(input)
        if (url.includes('/api/captions/')) {
          return Promise.resolve(
            jsonResponse({
              videoId: VIDEO_ID,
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
            }),
          )
        }
        return defaultFetch(input)
      })
      renderPage({ subtitleMode: 'lines' })
      openPlayer()
      await loadYoutubeVideo()
      fireEvent.click(await screen.findByRole('button', { name: 'Load the YouTube player' }))
      expect(await screen.findByRole('button', { name: 'Queue Eins' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Queue Vier' })).toBeNull()

      // Player advances to 31.5s: the poll picks it up, no wall-clock wait.
      await act(async () => {
        current.value = 31.5
        await new Promise((resolve) => setTimeout(resolve, 300))
      })
      expect(await screen.findByRole('button', { name: 'Queue Vier' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Queue Eins' })).toBeNull()

      // Pausing freezes the clock: subtitles stay put while time passes.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 300))
      })
      expect(screen.getByRole('button', { name: 'Queue Vier' })).toBeInTheDocument()

      // Cue taps seek through the player API, not a frame reload.
      fireEvent.click(screen.getByRole('button', { name: 'Queue Drei' }).closest('li')!)
      await waitFor(() => expect(seekTo).toHaveBeenCalledWith(21.01, true))
      expect(await screen.findByRole('button', { name: 'Queue Drei' })).toBeInTheDocument()
    } finally {
      delete window.YT
    }
  })
})
