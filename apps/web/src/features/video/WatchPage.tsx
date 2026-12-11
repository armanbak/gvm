import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowSquareOut,
  ArrowsInSimple,
  ArrowsOutSimple,
  BookmarkSimple,
  CaretDown,
  ChatText,
  Check,
  Clock,
  ClockCounterClockwise,
  Copy,
  FolderSimple,
  House,
  Link as LinkIcon,
  List,
  MagnifyingGlass,
  PlayCircle,
  Trash,
  UploadSimple,
  Users,
  X,
} from '@phosphor-icons/react'
import {
  type CaptionCue,
  type LibraryVideo,
  type WatchHistoryItem,
  type YoutubePlaylistSummary,
  type YoutubeVideoSummary,
} from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { PageHeader } from '../../components/ui/PageHeader'
import { TextArea, TextField } from '../../components/ui/FormField'
import { Spinner } from '../../components/ui/Spinner'
import { EmptyState } from '../../components/ui/EmptyState'
import {
  decodeSubtitleBytes,
  parseSubtitleFile,
  parseVideoLink,
  shiftCues,
} from '../../lib/captions'
import {
  forgetLocalVideo,
  getLocalVideo,
  listLocalVideos,
  rememberLocalVideo,
  updateLocalVideoPosition,
  type LocalVideoEntry,
} from './localLibrary'
import {
  deleteFileHandle,
  openRememberedFile,
  pickVideoFile,
  saveFileHandle,
  supportsFilePicker,
} from './localFileAccess'
import { readSubtitleOffset, writeSubtitleOffset } from './subtitleOffset'
import { AiDialog } from '../ai/AiDialog'
import {
  useDeleteHistoryItemMutation,
  useFollowStarterChannelsMutation,
  useGeneratePersianOnlyMutation,
  useGetCaptionsQuery,
  useGetRelatedVideosQuery,
  useGetYoutubeHomeQuery,
  useListFollowedChannelsQuery,
  useListPlaylistsQuery,
  useSavePlaylistMutation,
  useSaveWatchProgressMutation,
} from '../api/apiSlice'
import { beginInteractiveAi, endInteractiveAi } from './aiActivity'
import { QueuePanel } from './QueuePanel'
import { emptyPersianResult, persianErrorMessage, type PersianResult } from './persian'
import { readPersianCache, removePersianCache, writePersianCache } from './persianCache'
import { SubtitleView } from './SubtitleView'
import { TranscriptPanel } from './TranscriptPanel'
import { readSubtitleLayout, writeSubtitleLayout, type SubtitleLayout } from './subtitleLayout'
import { UploadPlayer } from './UploadPlayer'
import { VideoFullscreen } from './VideoFullscreen'
import { usePersianPrefetch } from './usePersianPrefetch'
import { useVideoSection } from './useVideoSection'
import { readPlayerSession, writePlayerSession } from './playerSession'
import {
  dequeue,
  enqueue,
  persianFailed,
  persianLoading,
  persianReady,
  queueForVideo,
  queueItemMatchesSurface,
  queueItemMatchesWord,
  queueUnit,
  queueUnitWords,
  videoKeyFor,
} from './queueSlice'
import { WatchPlayerBar } from './WatchPlayerBar'
import { FollowButton, formatSeconds, relativeDate } from './watch/cards'
import { SaveVideoDialog, type SaveVideoInput } from './watch/SaveVideoDialog'
import {
  setIgnoredChannels,
  setPlayerAutoplayNext,
  setPlayerSubtitleLayout,
  setShowRelatedVideos,
  setShowStarterSuggestions,
  setWatchFeedChannelIds,
} from '../settings/settingsSlice'
import { readWatchHomeCache, writeWatchHomeCache } from './watch/homeCache'
import { WatchSearchBar } from './watch/WatchSearchBar'
import { YouTubePlayer } from './YouTubePlayer'

/*
 * Watch has seven sub-views. Loading them as separate chunks keeps the first
 * visit to the page small; the loaders below also let us warm the chunks
 * before a tab is tapped so switching views never waits on the network.
 */
const loadWatchHomeView = () => import('./watch/WatchHomeView')
const loadWatchChannelsView = () => import('./watch/WatchChannelsView')
const loadWatchChannelView = () => import('./watch/WatchChannelView')
const loadWatchHistoryView = () => import('./watch/WatchHistoryView')
const loadWatchPlaylistsView = () => import('./watch/WatchPlaylistsView')
const loadWatchSearchView = () => import('./watch/WatchSearchView')
const loadVideoLibrary = () => import('./VideoLibrary')
const loadPlaylistPanel = () => import('./PlaylistPanel')

const WatchHomeView = lazy(() =>
  loadWatchHomeView().then((module) => ({ default: module.WatchHomeView })),
)
const WatchChannelsView = lazy(() =>
  loadWatchChannelsView().then((module) => ({ default: module.WatchChannelsView })),
)
const WatchChannelView = lazy(() =>
  loadWatchChannelView().then((module) => ({ default: module.WatchChannelView })),
)
const WatchHistoryView = lazy(() =>
  loadWatchHistoryView().then((module) => ({ default: module.WatchHistoryView })),
)
const WatchPlaylistsView = lazy(() =>
  loadWatchPlaylistsView().then((module) => ({ default: module.WatchPlaylistsView })),
)
const WatchSearchView = lazy(() =>
  loadWatchSearchView().then((module) => ({ default: module.WatchSearchView })),
)
const VideoLibrary = lazy(() =>
  loadVideoLibrary().then((module) => ({ default: module.VideoLibrary })),
)
const PlaylistPanel = lazy(() =>
  loadPlaylistPanel().then((module) => ({ default: module.PlaylistPanel })),
)

function WatchViewFallback() {
  return (
    <div className="mt-6 space-y-3" aria-label="Loading Watch section">
      <div className="h-8 w-48 animate-pulse rounded-full bg-surface-2" />
      <div className="h-64 animate-pulse rounded-3xl border border-border bg-surface-2" />
    </div>
  )
}

type Source =
  | { kind: 'none' }
  | { kind: 'youtube'; videoId: string }
  | {
      kind: 'upload'
      name: string
      videoUrl: string | null
      cues: CaptionCue[]
      /** Stable local bucket, independent of the temporary blob URL. */
      videoKey: string
    }

type WatchView =
  | 'home'
  | 'search'
  | 'history'
  | 'channels'
  | 'channel'
  | 'playlists'
  | 'playlist'
  | 'library'
  | 'player'

const VIEWS: WatchView[] = [
  'home',
  'search',
  'history',
  'channels',
  'channel',
  'playlists',
  'playlist',
  'library',
  'player',
]

/** Chunk loader per tab, used to warm views on hover, focus and idle. */
const WATCH_VIEW_LOADERS: Partial<Record<WatchView, () => Promise<unknown>>> = {
  home: loadWatchHomeView,
  search: loadWatchSearchView,
  history: loadWatchHistoryView,
  channels: loadWatchChannelsView,
  channel: loadWatchChannelView,
  playlists: loadWatchPlaylistsView,
  playlist: loadPlaylistPanel,
  library: loadVideoLibrary,
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

const NAV_ITEMS: { view: WatchView; label: string; icon: typeof House }[] = [
  { view: 'home', label: 'Home', icon: House },
  { view: 'search', label: 'Search', icon: MagnifyingGlass },
  { view: 'history', label: 'History', icon: ClockCounterClockwise },
  { view: 'channels', label: 'Channels', icon: Users },
  { view: 'playlists', label: 'Playlists', icon: List },
  { view: 'library', label: 'Library', icon: FolderSimple },
  { view: 'player', label: 'Player', icon: PlayCircle },
]

/**
 * Reads a subtitle file's bytes and decodes them encoding-aware (UTF-8,
 * falling back to Windows-1252/UTF-16): a plain UTF-8 read destroys the
 * ä/ö/ü/ß of the many German .srt files still shipped in Latin-1.
 */
async function readUploadText(file: File): Promise<string> {
  // FileReader (not Blob.arrayBuffer, which jsdom lacks) for the raw bytes,
  // then the encoding-aware decode so Latin-1 umlauts survive.
  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () =>
      resolve(reader.result instanceof ArrayBuffer ? new Uint8Array(reader.result) : new Uint8Array())
    reader.onerror = () => reject(new Error('That subtitle file could not be read.'))
    reader.readAsArrayBuffer(file)
  })
  return decodeSubtitleBytes(bytes)
}

function viewFromParams(params: URLSearchParams): WatchView {
  const raw = params.get('view')
  if (raw && (VIEWS as string[]).includes(raw)) return raw as WatchView
  if (params.get('v')) return 'player'
  return 'home'
}

function thumbnailFor(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
}

/** The same file keeps its queue/caches after a reload; a different file does not. */
function uploadKeyForFile(file: File): string {
  return `local:${file.name}:${file.size}:${file.lastModified}`
}

/** Pasted subtitles have no file identity, so their track shape stands in for one. */
function pastedKeyFor(cues: CaptionCue[]): string {
  const first = cues[0]
  const last = cues[cues.length - 1]
  return `local:pasted:${cues.length}:${first?.start ?? 0}:${last?.end ?? 0}`
}

function viewCountText(count: number | null): string {
  if (!count || count <= 0) return ''
  return `${new Intl.NumberFormat('de-DE').format(count)} Aufrufe`
}

interface HistoryMeta {
  videoId: string
  title: string
  channelId: string | null
  channelTitle: string
  thumbnailUrl: string
  durationText: string | null
  durationSeconds: number | null
}

/**
 * Keep the subtitle coordinate system on the picture, not the whole screen.
 * In fullscreen a portrait phone shows a centred 16:9 video with large black
 * bars; the overlay must move with the picture instead of drifting to the
 * bottom of the viewport.
 */
function SubtitleCanvas({ active, children }: { active: boolean; children: ReactNode }) {
  if (!active) return <>{children}</>
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <div data-subtitle-canvas className="relative aspect-video max-h-full w-full">
        {children}
      </div>
    </div>
  )
}

/** Learn from videos: YouTube captions (cached) or an uploaded subtitle file. */
export default function WatchPage() {
  const dispatch = useAppDispatch()
  const subtitleMode = useAppSelector((state) => state.settings.subtitleMode)
  const subtitleLines = useAppSelector((state) => state.settings.subtitleLines)
  const subtitleOverlayLines = useAppSelector((state) => state.settings.subtitleOverlayLines)
  const subtitleTap = useAppSelector((state) => state.settings.subtitleTap)
  const queueLimit = useAppSelector((state) => state.settings.queueLimit)
  const bubbleModel = useAppSelector((state) => state.settings.bubbleModel)
  const playerSpeed = useAppSelector((state) => state.settings.playerSpeed)
  const playerSeekSeconds = useAppSelector((state) => state.settings.playerSeekSeconds)
  const playerQuality = useAppSelector((state) => state.settings.playerQuality)
  const playerTheme = useAppSelector((state) => state.settings.playerTheme)
  const playerUseGlobalLayout = useAppSelector((state) => state.settings.playerUseGlobalLayout)
  const playerSubtitleLayout = useAppSelector((state) => state.settings.playerSubtitleLayout)
  const playerAutoplayNext = useAppSelector((state) => state.settings.playerAutoplayNext)
  const showRelatedVideos = useAppSelector((state) => state.settings.showRelatedVideos)
  const showStarterSuggestions = useAppSelector((state) => state.settings.showStarterSuggestions)
  const watchFeedChannelIds = useAppSelector((state) => state.settings.watchFeedChannelIds)
  const queue = useAppSelector((state) => state.videoQueue)

  const warmView = useCallback((next: WatchView) => {
    void WATCH_VIEW_LOADERS[next]?.().catch(() => {
      /* a failed warm-up simply leaves the tap to load the chunk normally */
    })
  }, [])

  // Warm the Channels chunk immediately (it is the most common tab and the
  // heaviest view), then the rest once the browser is idle. Hover/focus on a
  // tab also warms just that view, so switching never stalls on a fetch.
  useEffect(() => {
    warmView('channels')
    const warmRemaining = () => {
      for (const load of Object.values(WATCH_VIEW_LOADERS)) {
        void load?.().catch(() => {})
      }
    }
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warmRemaining, { timeout: 2500 })
      return () => window.cancelIdleCallback?.(id)
    }
    const timer = setTimeout(warmRemaining, 1200)
    return () => clearTimeout(timer)
  }, [warmView])

  const [searchParams, setSearchParams] = useSearchParams()
  const view = viewFromParams(searchParams)
  const searchQuery = view === 'search' ? (searchParams.get('q') ?? '') : ''
  const idParam = searchParams.get('id') ?? ''
  const initialVideo = searchParams.get('v')
  const initialVideoId = initialVideo && VIDEO_ID.test(initialVideo) ? initialVideo : null

  const [searchInput, setSearchInput] = useState(searchQuery)
  const [queueFull, setQueueFull] = useState(false)
  const [generatePersianOnly] = useGeneratePersianOnlyMutation()
  const [playbackRate, setPlaybackRate] = useState(
    () => readPlayerSession().playbackRate ?? playerSpeed,
  )
  const [quality, setQuality] = useState(() => readPlayerSession().quality ?? playerQuality)
  const [volume, setVolume] = useState(() => readPlayerSession().volume ?? 1)
  const [muted, setMuted] = useState(() => readPlayerSession().muted ?? false)
  const [qualities, setQualities] = useState<string[]>([])
  const [subtitleLayout, setSubtitleLayout] = useState<SubtitleLayout>(() => playerSubtitleLayout)
  const [playerPlaying, setPlayerPlaying] = useState(false)
  const [playerDuration, setPlayerDuration] = useState(0)
  /** Temporary on-video subtitle edit mode; the grip appears only then. */
  const [subtitleMoveMode, setSubtitleMoveMode] = useState(false)

  const [link, setLink] = useState('')
  const [source, setSource] = useState<Source>({ kind: 'none' })
  const [activeVideoId, setActiveVideoId] = useState<string | null>(initialVideoId)
  const [selectedVideo, setSelectedVideo] = useState<YoutubeVideoSummary | null>(null)
  // A ref, not state: the subtitle picker reads it in the same tick.
  const pendingVideoRef = useRef<{
    file: File
    url: string
    /** Set when the file came from the File System Access picker. */
    handle: FileSystemFileHandle | null
  } | null>(null)
  /** Files remembered on this device (`localLibrary`), most recent first. */
  const [remembered, setRemembered] = useState<LocalVideoEntry[]>(() => listLocalVideos())
  /** Entry awaiting a re-pick of its video file (no stored handle). */
  const [relinkEntry, setRelinkEntry] = useState<LocalVideoEntry | null>(null)
  const relinkInputRef = useRef<HTMLInputElement | null>(null)
  const videoInputRef = useRef<HTMLInputElement | null>(null)
  /** Subtitle/audio sync offset for the current video, in seconds. */
  const [subtitleShift, setSubtitleShift] = useState(0)
  const [pendingVideoName, setPendingVideoName] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [sourceOpen, setSourceOpen] = useState(false)
  const [pasting, setPasting] = useState(false)
  const [pastedText, setPastedText] = useState('')
  const [fallbackCues, setFallbackCues] = useState<CaptionCue[] | null>(null)
  const [time, setTime] = useState(0)
  const [seekSignal, setSeekSignal] = useState<{ time: number; nonce: number } | null>(null)
  const [togglePlaybackSignal, setTogglePlaybackSignal] = useState<{ nonce: number } | null>(null)
  const [resumeAt, setResumeAt] = useState(0)
  const [autoplay, setAutoplay] = useState(playerAutoplayNext)
  const [focusMode, setFocusMode] = useState(false)
  const [showTranscript, setShowTranscript] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const [lookup, setLookup] = useState<{
    selection: string
    sentence: string
    cue?: string
    sectionIds: string[]
    sectionName?: string
  } | null>(null)
  /** Library shelf of the playing video; null means ad-hoc (My Videos at save). */
  const [playing, setPlaying] = useState<{
    groupId: string
    categoryId: string
    videoId: string
    title: string
  } | null>(null)
  /** Playlist/shown title for ad-hoc videos, used before captions arrive. */
  const [adHocTitle, setAdHocTitle] = useState<string | null>(null)
  /**
   * Key of the single open Persian bubble (null when none). One slot for the
   * whole page: opening a bubble anywhere closes the others, and while one is
   * open both players stay paused.
   */
  const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
  const bubbleOpen = openBubbleKey !== null

  const [saveProgress] = useSaveWatchProgressMutation()
  const [deleteHistoryItem] = useDeleteHistoryItemMutation()
  const [followStarter, followStarterState] = useFollowStarterChannelsMutation()
  const [savePlaylist] = useSavePlaylistMutation()

  const youtubeId = source.kind === 'youtube' ? source.videoId : activeVideoId
  const videoKey =
    youtubeId !== null ? videoKeyFor(youtubeId) : source.kind === 'upload' ? source.videoKey : null
  const currentQueue = useMemo(() => queueForVideo(queue, videoKey), [queue, videoKey])
  const captionsQuery = useGetCaptionsQuery(youtubeId ?? '', { skip: !youtubeId })
  const relatedQuery = useGetRelatedVideosQuery(youtubeId ?? '', { skip: !youtubeId })
  const homeQuery = useGetYoutubeHomeQuery(
    { channelIds: watchFeedChannelIds },
    { skip: view !== 'home' },
  )
  // Paint the last home payload immediately, then let the live request replace
  // it. This hides the worker's per-channel RSS fan-out on a fresh reload.
  const cachedHome = useMemo(() => readWatchHomeCache(watchFeedChannelIds), [watchFeedChannelIds])
  useEffect(() => {
    if (homeQuery.data) writeWatchHomeCache(homeQuery.data, watchFeedChannelIds)
  }, [homeQuery.data, watchFeedChannelIds])
  // The worker paints cached feeds at once and warms cold ones in the
  // background. A first visit starts empty, so look again after the warm-up
  // window instead of making the reader press Refresh.
  const feedWarmRetries = useRef(0)
  useEffect(() => {
    const data = homeQuery.data
    if (view !== 'home' || !data || homeQuery.isFetching || homeQuery.isError) return
    if (data.feed.length > 0 || data.followed.length === 0) {
      feedWarmRetries.current = 0
      return
    }
    if (feedWarmRetries.current >= 2) return
    const timer = window.setTimeout(() => {
      feedWarmRetries.current += 1
      void homeQuery.refetch()
    }, 2_500)
    return () => window.clearTimeout(timer)
  }, [view, homeQuery.data, homeQuery.isFetching, homeQuery.isError, homeQuery.refetch])
  const channelsQuery = useListFollowedChannelsQuery()
  const {
    data: savedPlaylists,
    isLoading: playlistsLoading,
    isError: playlistsError,
  } = useListPlaylistsQuery(undefined, { skip: view === 'home' || view === 'history' })

  const followedIds = useMemo(
    () => new Set(channelsQuery.data?.channels.map((channel) => channel.channelId) ?? []),
    [channelsQuery.data],
  )
  const savedPlaylistIds = useMemo(
    () => new Set(savedPlaylists?.playlists.map((playlist) => playlist.playlistId) ?? []),
    [savedPlaylists],
  )
  const ignoredChannelIds = useAppSelector((state) => state.settings.ignoredChannelIds)
  const ignoredIds = useMemo(() => new Set(ignoredChannelIds), [ignoredChannelIds])
  const visibleRelated = useMemo(
    () =>
      (relatedQuery.data?.videos ?? []).filter(
        (video) => !video.channelId || !ignoredIds.has(video.channelId),
      ),
    [relatedQuery.data, ignoredIds],
  )
  const handleIgnoreChannel = useCallback(
    (channelId: string) => {
      if (ignoredChannelIds.includes(channelId)) return
      dispatch(setIgnoredChannels([...ignoredChannelIds, channelId]))
    },
    [dispatch, ignoredChannelIds],
  )
  const handleRestoreChannel = useCallback(
    (channelId: string) => {
      dispatch(setIgnoredChannels(ignoredChannelIds.filter((id) => id !== channelId)))
    },
    [dispatch, ignoredChannelIds],
  )
  const meta = captionsQuery.data?.meta ?? null
  const displayTitle =
    source.kind === 'upload'
      ? source.name
      : (playing?.title ??
        adHocTitle ??
        selectedVideo?.title ??
        meta?.title ??
        captionsQuery.data?.title ??
        'YouTube video')
  const displayChannelId = meta?.channelId ?? selectedVideo?.channelId ?? null
  const displayChannelTitle = meta?.channelTitle ?? selectedVideo?.channelTitle ?? ''
  const displayChannelAvatar = selectedVideo?.channelAvatarUrl ?? null
  const displayThumbnail =
    meta?.thumbnailUrl ?? selectedVideo?.thumbnailUrl ?? (youtubeId ? thumbnailFor(youtubeId) : '')
  const displayDurationSeconds = meta?.durationSeconds ?? selectedVideo?.durationSeconds ?? null
  const displayDurationText =
    selectedVideo?.durationText ??
    (displayDurationSeconds ? formatSeconds(displayDurationSeconds) : null)
  const displayViewCount = selectedVideo?.viewCountText ?? viewCountText(meta?.viewCount ?? null)
  const displayPublished =
    selectedVideo?.publishedText ?? (meta?.publishedAt ? relativeDate(meta.publishedAt) : '')
  const displayDescription = meta?.description ?? ''

  const studyTitle =
    source.kind === 'upload'
      ? source.name
      : (playing?.title ??
        adHocTitle ??
        selectedVideo?.title ??
        meta?.title ??
        captionsQuery.data?.title ??
        'Video words')

  const rawCues: CaptionCue[] | null =
    source.kind === 'upload'
      ? source.cues
      : (fallbackCues ?? captionsQuery.data?.track.cues ?? null)
  // The sync offset shifts the cues once, so the overlay, the lines below,
  // tap-to-seek and prefetch all read the same (spoken) timeline.
  const cues: CaptionCue[] | null = useMemo(
    () => (rawCues ? shiftCues(rawCues, subtitleShift) : null),
    [rawCues, subtitleShift],
  )

  usePersianPrefetch({
    cues,
    time,
    tap: subtitleTap,
    videoKey,
    playing: playerPlaying,
  })

  const captionsError = (() => {
    const error = captionsQuery.error as
      { data?: { error?: unknown; message?: unknown } } | undefined
    const detail = error?.data?.error ?? error?.data?.message
    return typeof detail === 'string' ? detail : null
  })()

  /* ------------------------------------------------------------- URL + sync */

  const setWatchView = useCallback(
    (next: WatchView, extra: Record<string, string | null | undefined> = {}) => {
      const params = new URLSearchParams()
      params.set('view', next)
      for (const [key, value] of Object.entries(extra)) {
        if (value) params.set(key, value)
      }
      setSearchParams(params)
    },
    [setSearchParams],
  )

  useEffect(() => {
    if (view === 'search') setSearchInput(searchQuery)
  }, [view, searchQuery])

  // Browser back/forward (or a hand-edited URL) can change the active video.
  useEffect(() => {
    if (view !== 'player') return
    const candidate = searchParams.get('v')
    if (!candidate || !VIDEO_ID.test(candidate)) return
    const current = source.kind === 'youtube' ? source.videoId : activeVideoId
    if (candidate === current) return
    setSource({ kind: 'none' })
    setActiveVideoId(candidate)
    setSelectedVideo(null)
    setAdHocTitle(null)
    setPlaying(null)
    setResumeAt(0)
    setFallbackCues(null)
    setSourceOpen(false)
  }, [view, searchParams, source, activeVideoId])

  /** Open the search view, optionally with a query. */
  const openSearch = useCallback(
    (query?: string) => {
      const next = query?.trim() ?? ''
      setSearchInput(next)
      setWatchView('search', next ? { q: next } : {})
    },
    [setWatchView],
  )

  const openChannel = useCallback(
    (channelId: string) => {
      setWatchView('channel', { id: channelId })
    },
    [setWatchView],
  )

  const openPlaylist = useCallback(
    (playlistId: string) => {
      setWatchView('playlist', { id: playlistId })
    },
    [setWatchView],
  )

  const playYoutube = useCallback(
    (video: YoutubeVideoSummary, resumeSeconds = 0) => {
      setProblem(null)
      setNotice(null)
      setSourceOpen(false)
      setSource({ kind: 'none' })
      setActiveVideoId(video.videoId)
      setPlaying(null)
      setAdHocTitle(video.title)
      setSelectedVideo(video)
      setResumeAt(Math.max(0, Math.floor(resumeSeconds)))
      setFallbackCues(null)
      setWatchView('player', { v: video.videoId })
    },
    [setWatchView],
  )

  const playLibraryVideo = useCallback(
    (video: LibraryVideo, categoryId: string) => {
      setProblem(null)
      setSourceOpen(false)
      setActiveVideoId(null)
      setAdHocTitle(null)
      setFallbackCues(null)
      // Keep the user-chosen library name: learned words file under it, not
      // under the live YouTube title (which may differ or change).
      setPlaying({ groupId: video.groupId, categoryId, videoId: video.videoId, title: video.title })
      setSelectedVideo({
        videoId: video.videoId,
        title: video.title,
        channelId: video.channelId ?? null,
        channelTitle: video.channelTitle ?? '',
        channelAvatarUrl: null,
        thumbnailUrl: video.thumbnailUrl ?? thumbnailFor(video.videoId),
        durationText: video.durationText ?? null,
        durationSeconds: null,
        viewCountText: null,
        publishedText: null,
        publishedAt: null,
      })
      setSource({ kind: 'youtube', videoId: video.videoId })
      setResumeAt(0)
      setWatchView('player', { v: video.videoId })
    },
    [setWatchView],
  )

  const playPlaylistVideo = useCallback(
    (videoId: string, title: string) => {
      playYoutube(
        {
          videoId,
          title,
          channelId: null,
          channelTitle: '',
          channelAvatarUrl: null,
          thumbnailUrl: thumbnailFor(videoId),
          durationText: null,
          durationSeconds: null,
          viewCountText: null,
          publishedText: null,
          publishedAt: null,
        },
        0,
      )
    },
    [playYoutube],
  )

  function resetPlayer(): void {
    setProblem(null)
    setSource({ kind: 'none' })
    setActiveVideoId(null)
    setPlaying(null)
    setAdHocTitle(null)
    setSelectedVideo(null)
    setResumeAt(0)
    setFallbackCues(null)
    setSourceOpen(true)
    setWatchView('player')
  }

  /* ------------------------------------------------------------- history sync */

  const timeVideoRef = useRef<string | null>(null)
  const positionRef = useRef(0)
  const durationRef = useRef(0)
  // Direct play/pause for the local file, registered by UploadPlayer so the
  // bar's click toggles synchronously (some engines only honor play() then).
  const uploadToggleRef = useRef<(() => void) | null>(null)
  const savedInitialRef = useRef<string | null>(null)
  const historyMetaRef = useRef<Record<string, HistoryMeta>>({})
  const historySaverRef = useRef<(videoId: string) => void>(() => {})

  if (youtubeId) {
    historyMetaRef.current[youtubeId] = {
      videoId: youtubeId,
      title: displayTitle,
      channelId: displayChannelId,
      channelTitle: displayChannelTitle,
      thumbnailUrl: displayThumbnail,
      durationText: displayDurationText,
      durationSeconds: displayDurationSeconds,
    }
  }

  historySaverRef.current = (videoId: string) => {
    const info = historyMetaRef.current[videoId]
    if (!info) return
    const positionSeconds = Math.max(0, Math.floor(positionRef.current))
    if (positionSeconds < 1) return
    void saveProgress({
      videoId,
      title: info.title,
      channelId: info.channelId,
      channelTitle: info.channelTitle,
      thumbnailUrl: info.thumbnailUrl,
      durationText: info.durationText,
      positionSeconds,
      durationSeconds: info.durationSeconds,
    })
      .unwrap()
      .catch(() => {
        /* progress sync is best effort; playback must never be interrupted */
      })
  }

  const handleTime = useCallback(
    (next: number) => {
      if (youtubeId) timeVideoRef.current = youtubeId
      positionRef.current = next
      setTime(next)
    },
    [youtubeId],
  )

  // Quality levels belong to one video; the preferred value is a session
  // preference seeded from settings.
  useEffect(() => {
    setQuality(readPlayerSession().quality ?? playerQuality)
    setQualities([])
    setSubtitleMoveMode(false)
  }, [videoKey, playerQuality])

  // Subtitle placement follows the global default unless the user chose to
  // keep per-video overrides. Committing a drag updates whichever one is live.
  useEffect(() => {
    setSubtitleLayout(
      playerUseGlobalLayout
        ? playerSubtitleLayout
        : readSubtitleLayout(videoKey, playerSubtitleLayout),
    )
  }, [videoKey, playerUseGlobalLayout, playerSubtitleLayout])

  const handleSubtitleLayoutChange = useCallback(
    (next: SubtitleLayout, commit = true) => {
      setSubtitleLayout(next)
      if (!commit) return
      if (playerUseGlobalLayout) dispatch(setPlayerSubtitleLayout(next))
      else writeSubtitleLayout(videoKey, next)
    },
    [dispatch, playerUseGlobalLayout, videoKey],
  )

  // Subtitle sync follows the video: each file/track keeps its own offset.
  useEffect(() => {
    setSubtitleShift(readSubtitleOffset(videoKey))
  }, [videoKey])

  const handleSubtitleShiftChange = useCallback(
    (seconds: number) => {
      setSubtitleShift(seconds)
      writeSubtitleOffset(videoKey, seconds)
    },
    [videoKey],
  )

  const refreshRemembered = useCallback(() => {
    setRemembered(listLocalVideos())
  }, [])

  const handlePlaybackRateChange = useCallback((rate: number) => {
    setPlaybackRate(rate)
    writePlayerSession({ playbackRate: rate })
  }, [])

  const handleVolumeChange = useCallback((nextVolume: number, nextMuted: boolean) => {
    setVolume(nextVolume)
    setMuted(nextMuted)
    writePlayerSession({ volume: nextVolume, muted: nextMuted })
  }, [])

  const handleQualityChange = useCallback((next: string) => {
    setQuality(next)
    writePlayerSession({ quality: next })
  }, [])

  // The animated backdrop rests while a video plays.
  useEffect(() => {
    const root = document.documentElement
    if (playerPlaying) root.dataset.videoPlaying = 'true'
    else delete root.dataset.videoPlaying
    return () => {
      delete root.dataset.videoPlaying
    }
  }, [playerPlaying])

  const handleDurationChange = useCallback((seconds: number) => {
    const value = Number.isFinite(seconds) && seconds > 0 ? seconds : 0
    durationRef.current = value
    setPlayerDuration(value)
  }, [])

  const registerUploadToggle = useCallback((toggle: (() => void) | null) => {
    uploadToggleRef.current = toggle
  }, [])

  const togglePlayback = useCallback(() => {
    // Local files toggle synchronously in the click handler; the YouTube
    // embed is cross-origin and still goes through its nonce signal.
    if (source.kind === 'upload' && source.videoUrl && uploadToggleRef.current) {
      uploadToggleRef.current()
      return
    }
    setTogglePlaybackSignal({ nonce: Date.now() })
  }, [source])

  // Switching sources restarts playback position and lookup state.
  useEffect(() => {
    timeVideoRef.current = null
    positionRef.current = 0
    savedInitialRef.current = null
    setTime(0)
    setSeekSignal(null)
    setTogglePlaybackSignal(null)
    setPlayerPlaying(false)
    setPlayerDuration(0)
    setSubtitleMoveMode(false)
    setLookup(null)
    setOpenBubbleKey(null)
    setQueueFull(false)
    setPasting(false)
    setPastedText('')
    setFallbackCues(null)
    setShowTranscript(false)
  }, [source, activeVideoId])

  // First durable resume point after a few seconds; periodic flushes follow.
  useEffect(() => {
    if (!youtubeId || timeVideoRef.current !== youtubeId || time < 2) return
    if (savedInitialRef.current === youtubeId) return
    savedInitialRef.current = youtubeId
    historySaverRef.current(youtubeId)
  }, [time, youtubeId])

  useEffect(() => {
    if (!youtubeId) return
    const videoId = youtubeId
    const timer = window.setInterval(() => {
      if (timeVideoRef.current === videoId) historySaverRef.current(videoId)
    }, 15_000)
    return () => {
      window.clearInterval(timer)
      if (timeVideoRef.current === videoId) historySaverRef.current(videoId)
    }
  }, [youtubeId])

  const handlePlayingChange = useCallback(
    (isPlaying: boolean) => {
      setPlayerPlaying(isPlaying)
      if (!isPlaying && youtubeId && timeVideoRef.current === youtubeId) {
        historySaverRef.current(youtubeId)
      }
      // A local file resumes where it stopped — on this device only.
      if (!isPlaying && source.kind === 'upload' && source.videoUrl) {
        updateLocalVideoPosition(
          source.videoKey,
          positionRef.current,
          durationRef.current || null,
        )
        refreshRemembered()
      }
    },
    [youtubeId, source, refreshRemembered],
  )

  // Local playback position, flushed periodically and whenever the source
  // (or the page) goes away, so an interrupted session still resumes.
  useEffect(() => {
    if (source.kind !== 'upload' || !source.videoUrl) return
    const key = source.videoKey
    const save = () =>
      updateLocalVideoPosition(key, positionRef.current, durationRef.current || null)
    const timer = window.setInterval(save, 10_000)
    return () => {
      window.clearInterval(timer)
      save()
    }
  }, [source])

  const handleEnded = useCallback(() => {
    if (!youtubeId) return
    historySaverRef.current(youtubeId)
    if (!autoplay || !showRelatedVideos) return
    const next = visibleRelated.find((video) => video.videoId !== youtubeId)
    if (next) playYoutube(next, 0)
  }, [autoplay, showRelatedVideos, visibleRelated, youtubeId, playYoutube])

  /* ------------------------------------------------------------------ sources */

  /** Cue taps seek without reloading: the player API jumps, then reports back. */
  function seekTo(next: number): void {
    setTime(next)
    setSeekSignal({ time: next, nonce: Date.now() })
  }

  // Revoke uploaded file URLs when they are replaced.
  useEffect(() => {
    if (source.kind !== 'upload') return
    const { videoUrl } = source
    if (!videoUrl) return
    return () => {
      if (videoUrl.startsWith('blob:')) URL.revokeObjectURL(videoUrl)
    }
  }, [source])

  useEffect(
    () => () => {
      if (pendingVideoRef.current) URL.revokeObjectURL(pendingVideoRef.current.url)
    },
    [],
  )

  function loadLink(): void {
    const parsed = parseVideoLink(link)
    setProblem(null)
    if (parsed.kind === 'video') {
      setSource({ kind: 'youtube', videoId: parsed.videoId })
      setActiveVideoId(null)
      setPlaying(null)
      setAdHocTitle(null)
      setSelectedVideo(null)
      setResumeAt(0)
      setFallbackCues(null)
      setSourceOpen(false)
      setLink('')
      setWatchView('player', { v: parsed.videoId })
    } else if (parsed.kind === 'playlist') {
      setLink('')
      openPlaylist(parsed.playlistId)
    } else {
      setProblem('That does not look like a YouTube link. Paste a video or playlist URL.')
      setSourceOpen(true)
    }
  }

  /** Pasted subtitles for a video YouTube keeps locked: study without a player. */
  function loadPasted(): void {
    try {
      const cues = parseSubtitleFile(pastedText)
      if (youtubeId) {
        // Keep the picture and replace only its learning track.
        setFallbackCues(cues)
        setPasting(false)
        setPastedText('')
        setProblem(null)
        return
      }
      if (source.kind === 'upload') {
        setSource({ ...source, cues })
        setPasting(false)
        setPastedText('')
        setProblem(null)
        return
      }
      setSource({
        kind: 'upload',
        name: 'Pasted subtitles',
        videoUrl: null,
        cues,
        videoKey: pastedKeyFor(cues),
      })
      setPlaying(null)
      setActiveVideoId(null)
      setSourceOpen(false)
      setPasting(false)
      setPastedText('')
      setProblem(null)
      setWatchView('player')
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Those subtitles could not be read.')
    }
  }

  /** Holds a picked video (input or system picker) until its subtitle lands. */
  function acceptPendingVideo(file: File, handle: FileSystemFileHandle | null): void {
    if (pendingVideoRef.current) URL.revokeObjectURL(pendingVideoRef.current.url)
    pendingVideoRef.current = { file, url: URL.createObjectURL(file), handle }
    setPendingVideoName(file.name)
    setProblem('Video picked — now add its subtitle file.')
  }

  function loadUpload(subtitleFile: File | null): void {
    const pendingVideo = pendingVideoRef.current
    if (!pendingVideo) {
      setProblem('Pick the video file first — the subtitle attaches to it.')
      return
    }
    if (!subtitleFile) {
      setProblem('Pick a subtitle file (.vtt or .srt) next to the video.')
      return
    }
    setProblem(null)
    setActiveVideoId(null)
    setPlaying(null)
    setSelectedVideo(null)
    const video = pendingVideo
    void readUploadText(subtitleFile)
      .then((text) => {
        const cues = parseSubtitleFile(text)
        if (source.kind === 'upload' && source.videoUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(source.videoUrl)
        }
        const videoKey = uploadKeyForFile(video.file)
        // A fresh pick starts at zero unless this exact file was watched
        // before — then it resumes where that session stopped.
        setResumeAt(Math.max(0, Math.floor(getLocalVideo(videoKey)?.positionSeconds ?? 0)))
        setSource({
          kind: 'upload',
          name: video.file.name,
          videoUrl: video.url,
          cues,
          videoKey,
        })
        // Remembered on this device only: the file handle (when the picker
        // offered one) plus the parsed subtitles and resume data. The video
        // bytes themselves are never uploaded or copied.
        if (video.handle) void saveFileHandle(videoKey, video.handle)
        rememberLocalVideo({
          videoKey,
          name: video.file.name,
          size: video.file.size,
          lastModified: video.file.lastModified,
          type: video.file.type,
          subtitleName: subtitleFile.name,
          cues,
        })
        refreshRemembered()
        pendingVideoRef.current = null
        setPendingVideoName(null)
        setSourceOpen(false)
        setWatchView('player')
      })
      .catch((error: unknown) => {
        setProblem(error instanceof Error ? error.message : 'That subtitle file could not be read.')
      })
  }

  /** Plays a remembered file with its remembered subtitles and resume point. */
  function playRemembered(entry: LocalVideoEntry, file: File): void {
    setProblem(null)
    setNotice(null)
    setActiveVideoId(null)
    setPlaying(null)
    setSelectedVideo(null)
    setFallbackCues(null)
    if (source.kind === 'upload' && source.videoUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(source.videoUrl)
    }
    setSource({
      kind: 'upload',
      name: entry.name,
      videoUrl: URL.createObjectURL(file),
      cues: entry.cues,
      videoKey: entry.videoKey,
    })
    setResumeAt(Math.max(0, Math.floor(entry.positionSeconds)))
    setSourceOpen(false)
    setWatchView('player')
    // Touch the entry so the shelf order follows the last play; the resume
    // position survives the upsert.
    rememberLocalVideo({
      videoKey: entry.videoKey,
      name: entry.name,
      size: entry.size,
      lastModified: entry.lastModified,
      type: entry.type,
      subtitleName: entry.subtitleName,
      cues: entry.cues,
    })
    refreshRemembered()
  }

  /**
   * Replays from the shelf: straight from disk when a handle was kept, else
   * the reader re-picks the same file once (subtitles/place already known).
   */
  async function playRememberedEntry(entry: LocalVideoEntry): Promise<void> {
    const file = await openRememberedFile(entry.videoKey).catch(() => null)
    if (file) {
      playRemembered(entry, file)
      return
    }
    setRelinkEntry(entry)
    setNotice(
      `Pick “${entry.name}” again — its subtitles and your place are remembered on this device.`,
    )
    relinkInputRef.current?.click()
  }

  function forgetRemembered(entry: LocalVideoEntry): void {
    forgetLocalVideo(entry.videoKey)
    void deleteFileHandle(entry.videoKey)
    if (relinkEntry?.videoKey === entry.videoKey) setRelinkEntry(null)
    refreshRemembered()
  }

  /* -------------------------------------------------------------- study tools */

  const { resolveVideoSection } = useVideoSection()

  const handleLookup = useCallback(
    (selection: string, sentence: string, cue?: string) => {
      // The section resolves first so the word files under the video's name.
      void (async () => {
        const dest = await resolveVideoSection({
          groupId: playing?.groupId ?? null,
          categoryId: playing?.categoryId ?? null,
          title: studyTitle,
        })
        setLookup({
          selection,
          sentence,
          cue,
          sectionIds: dest ? [dest.sectionId] : [],
          sectionName: dest?.sectionName,
        })
      })()
    },
    [resolveVideoSection, playing, studyTitle],
  )

  const explainPersian = useCallback(
    async (
      word: string,
      selection: string,
      sentence: string,
      cue?: string,
    ): Promise<PersianResult> => {
      // The bubble checks this too, but a retry or a meanwhile-opened bubble
      // still gets the same sentence-bound answer without another request.
      const cached = readPersianCache(videoKey, selection, sentence, bubbleModel)
      if (cached) return cached

      // Queue cache is keyed by the tapped surface form. The AI request sends
      // that surface unchanged and lets the model decide separable verbs,
      // fixed prepositions and phrases from the tapped line.
      dispatch(persianLoading({ surface: word, sentence, videoKey, model: bubbleModel }))
      try {
        const answer = await generatePersianOnly({
          selection,
          context: sentence,
          cue,
          model: bubbleModel,
        }).unwrap()
        if (!answer.persian) {
          dispatch(persianFailed({ surface: word, sentence, videoKey }))
          return emptyPersianResult()
        }
        const persianNote = typeof answer.persianNote === 'string' ? answer.persianNote : null
        const lemma = typeof answer.lemma === 'string' ? answer.lemma : null
        const formNote = typeof answer.formNote === 'string' ? answer.formNote : null
        const result: PersianResult = {
          persian: answer.persian,
          persianNote,
          ...(lemma ? { lemma } : {}),
          ...(formNote ? { formNote } : {}),
          error: null,
          source: 'ai',
        }
        writePersianCache(videoKey, selection, sentence, result, bubbleModel)
        dispatch(
          persianReady({
            surface: word,
            persian: answer.persian,
            persianNote,
            lemma,
            formNote,
            sentence,
            videoKey,
            model: bubbleModel,
            queueLimit,
          }),
        )
        return result
      } catch (error) {
        dispatch(persianFailed({ surface: word, sentence, videoKey }))
        return { persian: null, persianNote: null, error: persianErrorMessage(error) }
      }
    },
    [dispatch, generatePersianOnly, bubbleModel, videoKey, queueLimit],
  )

  // Tell background prefetch to stand down while the reader waits for a tap.
  const handleExplainPersian = useCallback(
    async (
      word: string,
      selection: string,
      sentence: string,
      cue?: string,
    ): Promise<PersianResult> => {
      beginInteractiveAi()
      try {
        return await explainPersian(word, selection, sentence, cue)
      } finally {
        endInteractiveAi()
      }
    },
    [explainPersian],
  )

  /**
   * Regenerating a cached bubble answer drops the old entry first, so the
   * normal lookup path runs again and writes the fresh answer back.
   */
  const handleRegenerateMeaning = useCallback(
    async (selection: string, sentence: string): Promise<PersianResult | null> => {
      removePersianCache(videoKey, selection, sentence)
      beginInteractiveAi()
      try {
        const result = await explainPersian(selection, selection, sentence)
        return result.persian ? result : null
      } finally {
        endInteractiveAi()
      }
    },
    [explainPersian, videoKey],
  )

  const handleQueue = useCallback(
    (surface: string, sentence: string, atTime?: number, cue?: string) => {
      const existing = currentQueue.find((item) => queueItemMatchesSurface(item, surface, sentence))
      // A second tap on the same word in the same sentence removes that word.
      // A recognised phrase is its own row next to it; drop the phrase with the
      // last constituent word so the pair toggles together.
      if (existing) {
        dispatch(dequeue(existing.id))
        for (const item of currentQueue) {
          if (item.id === existing.id || !queueItemMatchesWord(item, surface, sentence)) continue
          const unit = queueUnit(item).trim().toLocaleLowerCase('de')
          const hasOtherWord = currentQueue.some(
            (other) =>
              other.id !== existing.id &&
              other.id !== item.id &&
              other.sentence === sentence &&
              other.surface.trim().toLocaleLowerCase('de') !== unit &&
              queueUnitWords(unit).includes(other.surface.trim().toLocaleLowerCase('de')),
          )
          if (!hasOtherWord) dispatch(dequeue(item.id))
        }
        setQueueFull(false)
        return
      }
      // In instant modes the bubble may already have recognised the full unit
      // (separable infinitive, fixed preposition or phrase). Queue the tapped
      // word as its own entry and, when the answer is ready, the recognised
      // unit as a separate entry. Queue-only mode has no instant answer and
      // keeps the clicked word; a failed or unavailable model does the same.
      const cached =
        subtitleTap === 'queue' ? null : readPersianCache(videoKey, surface, sentence, bubbleModel)
      const lemma = cached?.lemma?.trim() ?? ''
      const phrase =
        lemma && lemma.toLocaleLowerCase('de') !== surface.trim().toLocaleLowerCase('de')
          ? lemma
          : null
      const phraseExists = phrase
        ? currentQueue.some((item) => queueItemMatchesSurface(item, phrase, sentence))
        : false
      const needed = 1 + (phrase && !phraseExists ? 1 : 0)
      if (currentQueue.length + needed > queueLimit) {
        setQueueFull(true)
        return
      }
      setQueueFull(false)
      const base = {
        surface,
        sentence,
        cue: cue ?? null,
        videoId: youtubeId,
        videoTitle: studyTitle,
        videoKey: videoKey ?? undefined,
        // A word queued from the transcript belongs to its cue, not to
        // whatever position the video happens to be paused at.
        time: atTime ?? time,
        groupId: playing?.groupId ?? null,
        categoryId: playing?.categoryId ?? null,
      }
      if (cached?.persian && phrase) {
        dispatch(enqueue(base))
        dispatch(
          enqueue({
            ...base,
            surface: phrase,
            persian: cached.persian,
            persianNote: cached.persianNote ?? null,
            persianLemma: phrase,
            persianFormNote: cached.formNote ?? null,
            persianStatus: 'ready',
            persianSentence: sentence,
            persianModel: bubbleModel,
          }),
        )
        return
      }
      dispatch(
        enqueue({
          ...base,
          ...(cached?.persian
            ? {
                persian: cached.persian,
                persianNote: cached.persianNote ?? null,
                persianLemma: cached.lemma ?? null,
                persianFormNote: cached.formNote ?? null,
                persianStatus: 'ready' as const,
                persianSentence: sentence,
                persianModel: bubbleModel,
              }
            : {}),
        }),
      )
    },
    [
      dispatch,
      studyTitle,
      youtubeId,
      videoKey,
      time,
      playing,
      currentQueue,
      queueLimit,
      subtitleTap,
      bubbleModel,
    ],
  )

  /* ---------------------------------------------------------------- actions */

  function copyVideoLink(): void {
    if (!youtubeId) return
    const url = `https://www.youtube.com/watch?v=${youtubeId}`
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).then(
        () => setNotice('Video link copied.'),
        () => setNotice('The link could not be copied.'),
      )
      return
    }
    setNotice(url)
  }

  function removeHistory(item: WatchHistoryItem): void {
    void deleteHistoryItem(item.videoId)
      .unwrap()
      .catch(() => setNotice('That history entry could not be removed.'))
  }

  function followStarterPack(): void {
    setNotice(null)
    void followStarter()
      .unwrap()
      .then(() => setNotice('The starter pack is now in your channels.'))
      .catch(() => setNotice('The starter pack could not be followed. Try again.'))
  }

  /** Save a playlist straight from a search or channel shelf, photo included. */
  const quickSavePlaylist = useCallback(
    (playlist: YoutubePlaylistSummary) => {
      setNotice(null)
      void savePlaylist({
        playlistId: playlist.playlistId,
        title: playlist.title,
        thumbnailUrl: playlist.thumbnailUrl ?? undefined,
        channelId: playlist.channelId ?? undefined,
        channelTitle: playlist.channelTitle || undefined,
        videoCountText: playlist.videoCountText ?? undefined,
      })
        .unwrap()
        .then(() => setNotice(`“${playlist.title}” was saved with its photo.`))
        .catch(() => setNotice('That playlist could not be saved. Try again.'))
    },
    [savePlaylist],
  )

  const playerFollowChannel = displayChannelId
    ? {
        channelId: displayChannelId,
        title: displayChannelTitle,
        handle: '',
        avatarUrl: displayChannelAvatar ?? '',
        bannerUrl: '',
        description: '',
        subscriberText: '',
        category: 'other' as const,
      }
    : null

  const saveVideoInput: SaveVideoInput | null = youtubeId
    ? {
        videoId: youtubeId,
        title: displayTitle,
        channelId: displayChannelId,
        channelTitle: displayChannelTitle,
        thumbnailUrl: displayThumbnail,
        durationText: displayDurationText,
      }
    : null

  const showSourcePanel = sourceOpen || (!youtubeId && source.kind !== 'upload')

  /* ------------------------------------------------------------------ render */

  return (
    <>
      <PageHeader title="Watch" />

      <section className="rounded-2xl border border-border bg-surface p-2 shadow-sm">
        <WatchSearchBar value={searchInput} onChange={setSearchInput} onSubmit={openSearch} />
      </section>

      <nav
        aria-label="Watch sections"
        className="no-scrollbar -mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1"
      >
        {NAV_ITEMS.map((item) => {
          const active =
            item.view === view ||
            (item.view === 'channels' && view === 'channel') ||
            (item.view === 'playlists' && view === 'playlist')
          const Icon = item.icon
          return (
            <button
              key={item.view}
              type="button"
              aria-current={active ? 'page' : undefined}
              className={[
                'inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[13px] font-semibold transition-colors sm:justify-start sm:px-3.5 sm:text-sm',
                active
                  ? 'border-accent/40 bg-accent-soft text-accent-strong'
                  : 'border-border bg-surface text-muted hover:text-text',
              ].join(' ')}
              onPointerEnter={() => warmView(item.view)}
              onFocus={() => warmView(item.view)}
              onClick={() =>
                setWatchView(item.view, item.view === 'player' && youtubeId ? { v: youtubeId } : {})
              }
            >
              <Icon size={16} weight={active ? 'fill' : 'bold'} />
              {item.label}
            </button>
          )
        })}
      </nav>

      {notice && (
        <div
          role="status"
          className="mt-3 flex items-start justify-between gap-3 rounded-2xl border border-accent/30 bg-accent-soft/60 px-4 py-3 text-sm text-accent-strong"
        >
          <p className="min-w-0">{notice}</p>
          <button
            type="button"
            className="icon-btn h-8 w-8 shrink-0"
            aria-label="Dismiss message"
            onClick={() => setNotice(null)}
          >
            <X size={15} weight="bold" />
          </button>
        </div>
      )}

      <Suspense fallback={<WatchViewFallback />}>
        {view === 'home' && (
          <WatchHomeView
            home={homeQuery.data ?? cachedHome ?? undefined}
            channels={channelsQuery.data?.channels ?? []}
            loading={homeQuery.isLoading && !cachedHome}
            error={homeQuery.isError}
            followingStarterBusy={followStarterState.isLoading}
            refreshing={homeQuery.isFetching}
            selectedChannelIds={watchFeedChannelIds}
            onSelectChannelIds={(ids) => dispatch(setWatchFeedChannelIds(ids))}
            onPlay={playYoutube}
            onOpenChannel={openChannel}
            onOpenChannels={() => setWatchView('channels')}
            onOpenSearch={openSearch}
            onOpenHistory={() => setWatchView('history')}
            onFollowStarter={followStarterPack}
            onRefresh={() => void homeQuery.refetch()}
            onRemoveHistory={removeHistory}
          />
        )}

        {view === 'history' && (
          <WatchHistoryView onPlay={playYoutube} onOpenSearch={() => openSearch()} />
        )}

        {view === 'search' && (
          <WatchSearchView
            query={searchQuery}
            followedIds={followedIds}
            savedPlaylistIds={savedPlaylistIds}
            onSearch={openSearch}
            onPlay={playYoutube}
            onOpenChannel={openChannel}
            onOpenPlaylist={openPlaylist}
            onOpenChannels={() => setWatchView('channels')}
            onSavePlaylist={quickSavePlaylist}
          />
        )}

        {view === 'channels' && (
          <WatchChannelsView
            channels={channelsQuery.data?.channels ?? []}
            loading={channelsQuery.isLoading}
            error={channelsQuery.isError}
            followedIds={followedIds}
            ignoredIds={ignoredIds}
            followingStarterBusy={followStarterState.isLoading}
            showStarterSuggestions={showStarterSuggestions}
            onOpenChannel={openChannel}
            onFollowStarter={followStarterPack}
            onIgnoreChannel={handleIgnoreChannel}
            onRestoreChannel={handleRestoreChannel}
            onHideStarterSuggestions={() => dispatch(setShowStarterSuggestions(false))}
          />
        )}

        {view === 'channel' && (
          <WatchChannelView
            key={idParam}
            channelId={idParam}
            following={followedIds.has(idParam)}
            savedPlaylistIds={savedPlaylistIds}
            onBack={() => setWatchView('channels')}
            onPlay={playYoutube}
            onOpenPlaylist={openPlaylist}
            onSavePlaylist={quickSavePlaylist}
          />
        )}

        {view === 'playlists' && (
          <WatchPlaylistsView
            playlists={savedPlaylists?.playlists ?? []}
            loading={playlistsLoading}
            error={playlistsError}
            onOpenPlaylist={openPlaylist}
          />
        )}

        {view === 'playlist' && (
          <div className="mt-4">
            <button
              type="button"
              className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-text"
              onClick={() => setWatchView('playlists')}
            >
              <ArrowLeft size={16} weight="bold" />
              All playlists
            </button>
            {idParam ? (
              <PlaylistPanel key={idParam} playlistId={idParam} onPlay={playPlaylistVideo} />
            ) : (
              <EmptyState icon={List} title="No playlist selected">
                Go back to saved playlists, or paste a YouTube playlist link there.
              </EmptyState>
            )}
          </div>
        )}

        {view === 'library' && (
          <div className="mt-4">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold tracking-tight">My videos</h2>
                <p className="mt-0.5 text-sm text-muted">
                  Saved videos and groups. Learned words file into the group you choose.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-outline min-h-9 px-3 text-sm"
                onClick={() => openSearch()}
              >
                <MagnifyingGlass size={16} weight="bold" />
                Find a video
              </button>
            </div>
            <VideoLibrary onPlay={playLibraryVideo} />
          </div>
        )}
      </Suspense>

      {view === 'player' && (
        <section className="mt-3" aria-label="Player">
          {showSourcePanel && (
            <section className="card" aria-label="Video source">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold">Open a video</h2>
                  <p className="mt-0.5 text-sm text-muted">
                    Paste a YouTube link, or play a video file from this device with its subtitle
                    file.
                  </p>
                </div>
                {(youtubeId || source.kind === 'upload') && (
                  <button
                    type="button"
                    className="icon-btn h-9 w-9"
                    aria-label="Close source panel"
                    onClick={() => setSourceOpen(false)}
                  >
                    <X size={17} weight="bold" />
                  </button>
                )}
              </div>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1">
                  <TextField
                    label="YouTube link"
                    value={link}
                    placeholder="Paste a video or playlist URL…"
                    onChange={setLink}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-primary shrink-0 sm:mb-0.5"
                  onClick={loadLink}
                >
                  <LinkIcon size={18} weight="bold" />
                  Load video
                </button>
              </div>
              <div className="mt-4 border-t border-border pt-3">
                <p className="muted-label mb-2">Or play one from this device</p>
                <p className="mb-2 text-xs text-muted">
                  The file stays on your device — it is never uploaded. Wortschatz only remembers
                  its place here, its subtitles and where you stopped watching.
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <label
                    className="btn btn-outline flex-1 cursor-pointer"
                    onClick={(event) => {
                      // Where the File System Access picker exists, use it:
                      // its handle is what lets the file be replayed later
                      // without picking it again. Elsewhere the input below
                      // opens as usual. If the advanced picker fails for any
                      // reason (older engine, partial implementation), fall
                      // back to the plain input so picking never dead-ends;
                      // a deliberate cancel (AbortError, resolved as null)
                      // is respected and opens nothing.
                      if (!supportsFilePicker()) return
                      event.preventDefault()
                      void pickVideoFile()
                        .then((picked) => {
                          if (picked) acceptPendingVideo(picked.file, picked.handle)
                        })
                        .catch(() => videoInputRef.current?.click())
                    }}
                  >
                    <UploadSimple size={18} weight="bold" />
                    {pendingVideoName ?? 'Video file'}
                    <input
                      ref={videoInputRef}
                      type="file"
                      accept="video/*"
                      className="hidden"
                      aria-label="Video file"
                      onChange={(event) => {
                        const file = event.target.files?.[0] ?? null
                        event.target.value = ''
                        if (!file) return
                        acceptPendingVideo(file, null)
                      }}
                    />
                  </label>
                  <label className="btn btn-outline flex-1 cursor-pointer">
                    <UploadSimple size={18} weight="bold" />
                    Subtitle file (.vtt/.srt)
                    <input
                      type="file"
                      accept=".vtt,.srt,text/vtt"
                      className="hidden"
                      aria-label="Subtitle file"
                      onChange={(event) => {
                        const file = event.target.files?.[0] ?? null
                        event.target.value = ''
                        loadUpload(file)
                      }}
                    />
                  </label>
                </div>
                {remembered.length > 0 && (
                  <div className="mt-4">
                    <p className="muted-label mb-2">Remembered on this device</p>
                    <ul className="space-y-1.5">
                      {remembered.map((entry) => (
                        <li
                          key={entry.videoKey}
                          className="flex items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2"
                        >
                          <button
                            type="button"
                            className="btn btn-primary min-h-8 shrink-0 px-2.5 text-xs"
                            aria-label={`Play ${entry.name}`}
                            onClick={() => void playRememberedEntry(entry)}
                          >
                            <PlayCircle size={15} weight="fill" />
                            Play
                          </button>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">{entry.name}</p>
                            <p className="truncate text-xs text-muted">
                              {entry.subtitleName ?? 'Saved subtitles'} · {entry.cues.length}{' '}
                              lines
                              {entry.positionSeconds >= 1 && (
                                <> · resume at {formatSeconds(entry.positionSeconds)}</>
                              )}
                            </p>
                          </div>
                          <button
                            type="button"
                            className="icon-btn h-8 w-8 shrink-0"
                            aria-label={`Forget ${entry.name}`}
                            title="Forget this file"
                            onClick={() => forgetRemembered(entry)}
                          >
                            <Trash size={15} weight="bold" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <input
                      ref={relinkInputRef}
                      type="file"
                      accept="video/*"
                      className="hidden"
                      aria-label="Remembered video file"
                      onChange={(event) => {
                        const file = event.target.files?.[0] ?? null
                        event.target.value = ''
                        const entry = relinkEntry
                        setRelinkEntry(null)
                        if (!file || !entry) return
                        const mismatched = file.name !== entry.name || file.size !== entry.size
                        playRemembered(entry, file)
                        if (mismatched) {
                          setNotice(
                            `“${file.name}” is not the remembered file (${entry.name}) — it plays with the remembered subtitles anyway.`,
                          )
                        }
                      }}
                    />
                  </div>
                )}
              </div>
              {problem && (
                <p role="alert" className="mt-3 text-base text-danger">
                  {problem}
                </p>
              )}
            </section>
          )}

          {youtubeId && (
            <>
              <div
                className="mt-3 overflow-hidden rounded-2xl border border-border bg-[#0b0d12] shadow-[0_24px_60px_-36px_rgba(0,0,0,0.75)] sm:rounded-3xl"
                data-player-theme={playerTheme === 'app' ? undefined : playerTheme}
              >
                <VideoFullscreen label={displayTitle}>
                  {({ active, supported, toggle }) => (
                    <>
                      <div
                        className={
                          active ? 'player-stage relative h-full w-full bg-black' : 'relative'
                        }
                      >
                        <div
                          className={
                            active
                              ? 'relative h-full w-full overflow-hidden'
                              : 'relative overflow-hidden rounded-2xl'
                          }
                        >
                          <YouTubePlayer
                            videoId={youtubeId}
                            seekSignal={seekSignal}
                            onTime={handleTime}
                            onDurationChange={handleDurationChange}
                            onPlayingChange={handlePlayingChange}
                            toggleSignal={togglePlaybackSignal}
                            onEnded={handleEnded}
                            paused={bubbleOpen}
                            startSeconds={resumeAt}
                            fill={active}
                            playbackRate={playbackRate}
                            quality={quality}
                            onQualitiesChange={setQualities}
                            volume={volume}
                            muted={muted}
                          />
                          {cues && (active || subtitleMode === 'overlay') && (
                            <SubtitleCanvas active={active}>
                              <SubtitleView
                                cues={cues}
                                time={time}
                                mode="overlay"
                                lines={subtitleLines}
                                overlayLines={subtitleOverlayLines}
                                layout={subtitleLayout}
                                onLayoutChange={handleSubtitleLayoutChange}
                                moveMode={subtitleMoveMode}
                                onMoveModeChange={setSubtitleMoveMode}
                                tap={subtitleTap}
                                onLookup={handleLookup}
                                onQueue={handleQueue}
                                onExplainPersian={handleExplainPersian}
                                onSeek={seekTo}
                                openBubbleKey={openBubbleKey}
                                onBubbleKeyChange={setOpenBubbleKey}
                                videoKey={videoKey}
                              />
                            </SubtitleCanvas>
                          )}
                        </div>
                      </div>
                      <WatchPlayerBar
                        videoKey={videoKey}
                        active={active}
                        supported={supported}
                        onToggleFullscreen={toggle}
                        playbackRate={playbackRate}
                        onPlaybackRateChange={handlePlaybackRateChange}
                        quality={quality}
                        qualities={qualities}
                        onQualityChange={handleQualityChange}
                        subtitleLayout={subtitleLayout}
                        onSubtitleLayoutChange={handleSubtitleLayoutChange}
                        subtitleMoveMode={subtitleMoveMode}
                        onSubtitleMoveModeChange={setSubtitleMoveMode}
                        subtitleShift={cues ? subtitleShift : undefined}
                        onSubtitleShiftChange={handleSubtitleShiftChange}
                        volume={volume}
                        muted={muted}
                        onVolumeChange={handleVolumeChange}
                        playing={playerPlaying}
                        duration={playerDuration}
                        time={time}
                        onSeek={seekTo}
                        onTogglePlayback={togglePlayback}
                        seekSeconds={playerSeekSeconds}
                        onRegenerateMeaning={handleRegenerateMeaning}
                        youtube
                      />
                      {!active && subtitleMode === 'lines' && cues && (
                        <div className="max-h-[46vh] overflow-y-auto border-t border-border bg-surface p-3 text-text sm:p-4">
                          <SubtitleView
                            cues={cues}
                            time={time}
                            mode="lines"
                            lines={subtitleLines}
                            tap={subtitleTap}
                            onLookup={handleLookup}
                            onQueue={handleQueue}
                            onExplainPersian={handleExplainPersian}
                            onSeek={seekTo}
                            openBubbleKey={openBubbleKey}
                            onBubbleKeyChange={setOpenBubbleKey}
                            videoKey={videoKey}
                          />
                        </div>
                      )}
                    </>
                  )}
                </VideoFullscreen>
              </div>

              <div className="mt-2 flex min-h-6 flex-wrap items-center gap-2 px-1 text-[11px] text-muted">
                {captionsQuery.isFetching && (
                  <span className="inline-flex items-center gap-1.5">
                    <Spinner size={13} /> Loading German subtitles…
                  </span>
                )}
                {!captionsQuery.isFetching && cues && (
                  <span className="inline-flex items-center gap-1.5">
                    <Check size={13} weight="bold" className="text-success-strong" />
                    {fallbackCues ? 'Using your pasted subtitles' : 'German subtitles ready'}
                  </span>
                )}
                {!captionsQuery.isFetching && !cues && !captionsQuery.error && (
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={13} /> Looking for a German track…
                  </span>
                )}
              </div>

              {captionsQuery.error && !fallbackCues && (
                <div className="mt-3 rounded-2xl border border-warning/40 bg-warning-soft/60 p-4">
                  <p className="text-sm font-semibold">German subtitles are not available.</p>
                  <p className="mt-1 text-sm text-muted">
                    {captionsError ||
                      'YouTube did not return a German track. The video still plays; you can paste a subtitle file to keep studying.'}
                  </p>
                  <button
                    type="button"
                    className="btn btn-ghost mt-2 min-h-9 px-2 text-sm"
                    aria-expanded={pasting}
                    onClick={() => {
                      setPasting((value) => !value)
                      setProblem(null)
                    }}
                  >
                    {pasting ? 'Hide subtitle paste' : 'Paste subtitles instead'}
                  </button>
                  {pasting && (
                    <div className="mt-2 space-y-2">
                      <TextArea
                        label="Subtitles (.vtt or .srt text)"
                        rows={6}
                        value={pastedText}
                        placeholder="WEBVTT&#10;&#10;00:00:01.000 --> 00:00:03.000&#10;Hallo Welt"
                        onChange={setPastedText}
                      />
                      <button
                        type="button"
                        className="btn btn-primary w-full"
                        disabled={!pastedText.trim()}
                        onClick={loadPasted}
                      >
                        Use pasted subtitles
                      </button>
                      {problem && (
                        <p role="alert" className="text-sm text-danger">
                          {problem}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div
                className={[
                  'mt-4 grid gap-5',
                  focusMode || !showRelatedVideos
                    ? 'grid-cols-1'
                    : 'lg:grid-cols-[minmax(0,1fr)_340px]',
                ].join(' ')}
              >
                <div className="min-w-0 space-y-4">
                  <section className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
                    <p className="muted-label mb-1 inline-flex items-center gap-1.5">
                      <PlayCircle size={14} weight="fill" />
                      Now playing
                    </p>
                    <h1 className="text-xl font-bold leading-snug tracking-tight sm:text-2xl">
                      {displayTitle}
                    </h1>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <span className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-surface-2">
                        {displayChannelAvatar ? (
                          <img
                            src={displayChannelAvatar}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : displayChannelTitle ? (
                          <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-accent-soft to-die-soft text-sm font-bold text-accent-strong">
                            {displayChannelTitle.slice(0, 1).toUpperCase()}
                          </span>
                        ) : (
                          <span className="flex h-full w-full items-center justify-center text-muted">
                            <Users size={18} />
                          </span>
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          className="block max-w-full truncate text-left text-sm font-bold hover:text-accent-strong disabled:hover:text-text"
                          disabled={!displayChannelId}
                          onClick={() => displayChannelId && openChannel(displayChannelId)}
                        >
                          {displayChannelTitle || 'YouTube'}
                        </button>
                        <p className="truncate text-xs text-muted">
                          {[displayViewCount, displayPublished].filter(Boolean).join(' · ') ||
                            'Public YouTube video'}
                        </p>
                      </div>
                      {playerFollowChannel && (
                        <FollowButton
                          channel={playerFollowChannel}
                          following={followedIds.has(playerFollowChannel.channelId)}
                        />
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
                      <button
                        type="button"
                        className="btn btn-primary min-h-9 px-3 text-sm"
                        onClick={() => setSaveOpen(true)}
                      >
                        <BookmarkSimple size={17} weight="bold" />
                        Save
                      </button>
                      {cues && cues.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-outline min-h-9 px-3 text-sm"
                          aria-expanded={showTranscript}
                          aria-controls="watch-transcript"
                          onClick={() => setShowTranscript((value) => !value)}
                        >
                          <ChatText size={16} weight="bold" />
                          Transcript
                        </button>
                      )}
                      <div className="ml-auto flex items-center gap-0.5">
                        <button
                          type="button"
                          className="icon-btn h-9 w-9"
                          aria-label={focusMode ? 'Show related videos' : 'Theater mode'}
                          aria-pressed={focusMode}
                          title={focusMode ? 'Show related videos' : 'Theater mode'}
                          onClick={() => setFocusMode((value) => !value)}
                        >
                          {focusMode ? (
                            <ArrowsInSimple size={17} weight="bold" />
                          ) : (
                            <ArrowsOutSimple size={17} weight="bold" />
                          )}
                        </button>
                        <button
                          type="button"
                          className="icon-btn h-9 w-9"
                          aria-label="Copy link"
                          title="Copy link"
                          onClick={copyVideoLink}
                        >
                          <Copy size={16} weight="bold" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn h-9 w-9"
                          aria-label="New source"
                          title="New source"
                          onClick={resetPlayer}
                        >
                          <LinkIcon size={16} weight="bold" />
                        </button>
                        <a
                          className="icon-btn h-9 w-9"
                          href={`https://www.youtube.com/watch?v=${youtubeId}`}
                          target="_blank"
                          rel="noreferrer"
                          aria-label="Open on YouTube"
                          title="Open on YouTube"
                        >
                          <ArrowSquareOut size={16} weight="bold" />
                        </a>
                      </div>
                    </div>

                    {displayDescription && (
                      <details className="group mt-4 rounded-xl bg-surface-2 px-3 py-2">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold">
                          <span>
                            {displayDescription.length > 300 ? 'Description' : 'About this video'}
                          </span>
                          <CaretDown
                            size={15}
                            weight="bold"
                            className="text-muted transition-transform group-open:rotate-180"
                          />
                        </summary>
                        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted">
                          {displayDescription}
                        </p>
                      </details>
                    )}

                    {!displayDescription && displayChannelId && (
                      <button
                        type="button"
                        className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-accent-strong hover:underline"
                        onClick={() => openChannel(displayChannelId)}
                      >
                        <Users size={16} weight="bold" />
                        Visit channel
                      </button>
                    )}
                  </section>

                  {showTranscript && cues && cues.length > 0 && (
                    <TranscriptPanel
                      cues={cues}
                      videoKey={videoKey}
                      onSeek={seekTo}
                      onQueue={handleQueue}
                      onLookup={handleLookup}
                      onExplainPersian={handleExplainPersian}
                      openBubbleKey={openBubbleKey}
                      onBubbleKeyChange={setOpenBubbleKey}
                      onClose={() => setShowTranscript(false)}
                    />
                  )}

                  {queueFull && (
                    <p
                      role="status"
                      className="rounded-2xl border border-warning/40 bg-warning-soft/60 p-3 text-sm text-muted"
                    >
                      The queue is full ({queueLimit} words) — clear it below or raise the limit in
                      Settings → Video.
                    </p>
                  )}

                  <QueuePanel key={videoKey ?? 'no-video'} videoKey={videoKey} />
                </div>

                {!focusMode && showRelatedVideos && (
                  <aside className="min-w-0 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-lg font-bold">Related videos</h2>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={autoplay}
                          onClick={() => {
                            const next = !autoplay
                            setAutoplay(next)
                            dispatch(setPlayerAutoplayNext(next))
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted"
                        >
                          <span
                            aria-hidden="true"
                            className={[
                              'relative h-5 w-9 rounded-full transition-colors',
                              autoplay ? 'bg-accent' : 'bg-border',
                            ].join(' ')}
                          >
                            <span
                              className={[
                                'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all',
                                autoplay ? 'left-[18px]' : 'left-0.5',
                              ].join(' ')}
                            />
                          </span>
                          Autoplay
                        </button>
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-danger"
                          aria-label="Remove recommendations"
                          onClick={() => {
                            dispatch(setShowRelatedVideos(false))
                            setNotice(
                              'Recommendations are hidden. Turn them back on in Settings → Video.',
                            )
                          }}
                          title="Remove recommendations"
                        >
                          <X size={13} weight="bold" />
                          Remove
                        </button>
                      </div>
                    </div>
                    {relatedQuery.isFetching && (
                      <div className="space-y-3">
                        {Array.from({ length: 3 }).map((_, index) => (
                          <div key={index} className="flex animate-pulse gap-2">
                            <div className="aspect-video w-[130px] shrink-0 rounded-xl bg-surface-2" />
                            <div className="flex-1 space-y-2 py-1">
                              <div className="h-3 rounded bg-surface-2" />
                              <div className="h-3 w-2/3 rounded bg-surface-2" />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {!relatedQuery.isFetching && visibleRelated.length === 0 && (
                      <p className="rounded-2xl border border-dashed border-border bg-surface-2/60 p-4 text-sm text-muted">
                        No related videos came back. Search for another channel or topic.
                      </p>
                    )}
                    <div className="space-y-3">
                      {visibleRelated.slice(0, 8).map((video) => (
                        <button
                          key={video.videoId}
                          type="button"
                          className="group flex w-full gap-2.5 text-left"
                          onClick={() => playYoutube(video, 0)}
                        >
                          <span className="relative aspect-video w-[132px] shrink-0 overflow-hidden rounded-xl bg-surface-2">
                            <img
                              src={video.thumbnailUrl}
                              alt=""
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                            {video.durationText && (
                              <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 text-[10px] font-bold text-white">
                                {video.durationText}
                              </span>
                            )}
                          </span>
                          <span className="min-w-0 flex-1 py-0.5">
                            <span className="line-clamp-2 text-sm font-semibold leading-snug group-hover:text-accent-strong">
                              {video.title}
                            </span>
                            <span className="mt-1 block truncate text-xs text-muted">
                              {video.channelTitle}
                            </span>
                            <span className="block truncate text-xs text-muted">
                              {video.viewCountText ??
                                relativeDate(video.publishedAt, video.publishedText)}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </aside>
                )}
              </div>
            </>
          )}

          {source.kind === 'upload' && (
            <>
              <div
                className="mt-3 overflow-hidden rounded-2xl border border-border bg-[#0b0d12] shadow-[0_24px_60px_-36px_rgba(0,0,0,0.75)] sm:rounded-3xl"
                data-player-theme={playerTheme === 'app' ? undefined : playerTheme}
              >
                <VideoFullscreen label={displayTitle}>
                  {({ active, supported, toggle }) => (
                    <>
                      <div
                        className={
                          active ? 'player-stage relative h-full w-full bg-black' : 'relative'
                        }
                      >
                        <div
                          className={
                            active
                              ? 'relative h-full w-full overflow-hidden'
                              : 'relative overflow-hidden rounded-2xl'
                          }
                        >
                          {source.videoUrl && (
                            <UploadPlayer
                              src={source.videoUrl}
                              onTime={handleTime}
                              seekSignal={seekSignal}
                              paused={bubbleOpen}
                              playbackRate={playbackRate}
                              volume={volume}
                              muted={muted}
                              fill={active}
                              onPlayingChange={handlePlayingChange}
                              onDurationChange={handleDurationChange}
                              startSeconds={resumeAt}
                              toggleSignal={togglePlaybackSignal}
                              autoPlay
                              onToggleReady={registerUploadToggle}
                              onEnded={handleEnded}
                              onError={(code) =>
                                setNotice(
                                  code === 4 || code === 3
                                    ? `“${displayTitle}” can't be played by this browser — its codec or container isn't supported (try an H.264 MP4 or a WebM file). The subtitles still work below.`
                                    : `“${displayTitle}” could not be played. The subtitles still work below.`,
                                )
                              }
                            />
                          )}
                          {cues && (active || (source.videoUrl && subtitleMode === 'overlay')) && (
                            <SubtitleCanvas active={active}>
                              <SubtitleView
                                cues={cues}
                                time={time}
                                mode="overlay"
                                lines={subtitleLines}
                                overlayLines={subtitleOverlayLines}
                                layout={subtitleLayout}
                                onLayoutChange={handleSubtitleLayoutChange}
                                moveMode={subtitleMoveMode}
                                onMoveModeChange={setSubtitleMoveMode}
                                tap={subtitleTap}
                                onLookup={handleLookup}
                                onQueue={handleQueue}
                                onExplainPersian={handleExplainPersian}
                                onSeek={seekTo}
                                openBubbleKey={openBubbleKey}
                                onBubbleKeyChange={setOpenBubbleKey}
                                videoKey={videoKey}
                              />
                            </SubtitleCanvas>
                          )}
                        </div>
                      </div>
                      <WatchPlayerBar
                        videoKey={videoKey}
                        active={active}
                        supported={supported}
                        onToggleFullscreen={toggle}
                        playbackRate={playbackRate}
                        onPlaybackRateChange={handlePlaybackRateChange}
                        quality={quality}
                        qualities={qualities}
                        onQualityChange={handleQualityChange}
                        subtitleLayout={subtitleLayout}
                        onSubtitleLayoutChange={handleSubtitleLayoutChange}
                        subtitleMoveMode={subtitleMoveMode}
                        onSubtitleMoveModeChange={setSubtitleMoveMode}
                        subtitleShift={cues ? subtitleShift : undefined}
                        onSubtitleShiftChange={handleSubtitleShiftChange}
                        volume={volume}
                        muted={muted}
                        onVolumeChange={handleVolumeChange}
                        playing={playerPlaying}
                        duration={playerDuration}
                        time={time}
                        onSeek={source.videoUrl ? seekTo : undefined}
                        onTogglePlayback={source.videoUrl ? togglePlayback : undefined}
                        seekSeconds={playerSeekSeconds}
                        onRegenerateMeaning={handleRegenerateMeaning}
                        youtube={false}
                      />
                      {!active && (subtitleMode === 'lines' || !source.videoUrl) && cues && (
                        <div className="max-h-[46vh] overflow-y-auto border-t border-border bg-surface p-3 text-text sm:p-4">
                          <SubtitleView
                            cues={cues}
                            time={time}
                            mode="lines"
                            lines={subtitleLines}
                            tap={subtitleTap}
                            onLookup={handleLookup}
                            onQueue={handleQueue}
                            onExplainPersian={handleExplainPersian}
                            onSeek={seekTo}
                            openBubbleKey={openBubbleKey}
                            onBubbleKeyChange={setOpenBubbleKey}
                            videoKey={videoKey}
                          />
                        </div>
                      )}
                    </>
                  )}
                </VideoFullscreen>
              </div>
              <div className="mt-4 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h1 className="text-xl font-bold tracking-tight">{displayTitle}</h1>
                  <p className="mt-0.5 text-sm text-muted">
                    Local video · {cues?.length ?? 0} subtitle lines
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {cues && cues.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-outline min-h-9 px-3 text-sm"
                      aria-expanded={showTranscript}
                      aria-controls="watch-transcript"
                      onClick={() => setShowTranscript((value) => !value)}
                    >
                      <ChatText size={16} weight="bold" />
                      Transcript
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-outline min-h-9 px-3 text-sm"
                    onClick={() => setSourceOpen(true)}
                  >
                    <UploadSimple size={16} weight="bold" />
                    Open another file
                  </button>
                </div>
              </div>
              {queueFull && (
                <p
                  role="status"
                  className="mt-3 rounded-2xl border border-warning/40 bg-warning-soft/60 p-3 text-sm text-muted"
                >
                  The queue is full ({queueLimit} words) — clear it below or raise the limit in
                  Settings → Video.
                </p>
              )}
              {showTranscript && cues && cues.length > 0 && (
                <div className="mt-4">
                  <TranscriptPanel
                    cues={cues}
                    videoKey={videoKey}
                    onSeek={seekTo}
                    onQueue={handleQueue}
                    onLookup={handleLookup}
                    onExplainPersian={handleExplainPersian}
                    openBubbleKey={openBubbleKey}
                    onBubbleKeyChange={setOpenBubbleKey}
                    onClose={() => setShowTranscript(false)}
                  />
                </div>
              )}
              <div className="mt-4">
                <QueuePanel key={videoKey ?? 'no-video'} videoKey={videoKey} />
              </div>
            </>
          )}
        </section>
      )}

      <SaveVideoDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        video={saveVideoInput}
        onOpenLibrary={() => setWatchView('library')}
      />

      {lookup && (
        <AiDialog
          open
          onOpenChange={(open) => {
            if (!open) setLookup(null)
          }}
          mode="save"
          task="meaning_for_selection"
          initial={lookup.selection}
          context={lookup.sentence}
          cue={lookup.cue}
          sectionIds={lookup.sectionIds}
          sectionName={lookup.sectionName}
          saveLabel="Save to library"
          dedupeLemmas
          onDuplicatesSkipped={(lemmas) =>
            setNotice(
              lemmas.length === 1
                ? `“${lemmas[0]}” is already in your library, so it was not added again.`
                : `${lemmas.length} words were already in your library and were not added again.`,
            )
          }
          onSaved={() => setLookup(null)}
        />
      )}
    </>
  )
}
