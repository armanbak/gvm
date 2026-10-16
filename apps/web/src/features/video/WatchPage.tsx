import { useCallback, useEffect, useRef, useState } from 'react'
import * as Tabs from '@radix-ui/react-tabs'
import { Link as LinkIcon, UploadSimple } from '@phosphor-icons/react'
import { detectSeparableVerb, type CaptionCue, type LibraryVideo } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { PageHeader } from '../../components/ui/PageHeader'
import { TextArea, TextField } from '../../components/ui/FormField'
import { Spinner } from '../../components/ui/Spinner'
import { EmptyState } from '../../components/ui/EmptyState'
import { parseSubtitleFile, parseVideoLink } from '../../lib/captions'
import { AiDialog } from '../ai/AiDialog'
import {
  useDeletePlaylistMutation,
  useGeneratePersianOnlyMutation,
  useGetCaptionsQuery,
  useListPlaylistsQuery,
} from '../api/apiSlice'
import { PlaylistPanel } from './PlaylistPanel'
import { QueuePanel } from './QueuePanel'
import { emptyPersianResult, persianErrorMessage, type PersianResult } from './persian'
import { SubtitleView } from './SubtitleView'
import { UploadPlayer } from './UploadPlayer'
import { VideoFullscreen } from './VideoFullscreen'
import { useVideoSection } from './useVideoSection'
import { VideoLibrary } from './VideoLibrary'
import { YouTubePlayer } from './YouTubePlayer'
import { enqueue, persianFailed, persianLoading, persianReady } from './queueSlice'

type Source =
  | { kind: 'none' }
  | { kind: 'youtube'; videoId: string }
  | { kind: 'upload'; name: string; videoUrl: string | null; cues: CaptionCue[] }

/** FileReader text read: works in every browser and in jsdom, unlike Blob.text(). */
function readUploadText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(new Error('That subtitle file could not be read.'))
    reader.readAsText(file)
  })
}

/** Learn from videos: YouTube captions (cached) or an uploaded subtitle file. */
export default function WatchPage() {
  const dispatch = useAppDispatch()
  const subtitleMode = useAppSelector((state) => state.settings.subtitleMode)
  const subtitleLines = useAppSelector((state) => state.settings.subtitleLines)
  const subtitleTap = useAppSelector((state) => state.settings.subtitleTap)
  const queueLimit = useAppSelector((state) => state.settings.queueLimit)
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const queue = useAppSelector((state) => state.videoQueue)
  const [queueFull, setQueueFull] = useState(false)
  const [generatePersianOnly] = useGeneratePersianOnlyMutation()

  const [link, setLink] = useState('')
  const [playlistLink, setPlaylistLink] = useState('')
  const [playlistProblem, setPlaylistProblem] = useState<string | null>(null)
  const [source, setSource] = useState<Source>({ kind: 'none' })
  const [playlistId, setPlaylistId] = useState<string | null>(null)
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null)
  // A ref, not state: the subtitle picker reads it in the same tick.
  const pendingVideoRef = useRef<{ file: File; url: string } | null>(null)
  const [pendingVideoName, setPendingVideoName] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [pasting, setPasting] = useState(false)
  const [pastedText, setPastedText] = useState('')
  const [time, setTime] = useState(0)
  const [seekSignal, setSeekSignal] = useState<{ time: number; nonce: number } | null>(null)
  const [lookup, setLookup] = useState<{
    selection: string
    sentence: string
    sectionIds: string[]
    sectionName?: string
  } | null>(null)
  const [tab, setTab] = useState<'player' | 'videos' | 'playlists'>('videos')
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

  const youtubeId = source.kind === 'youtube' ? source.videoId : activeVideoId
  const captionsQuery = useGetCaptionsQuery(youtubeId ?? '', { skip: !youtubeId })
  const { data: savedPlaylists } = useListPlaylistsQuery()
  const [deletePlaylist] = useDeletePlaylistMutation()

  // Switching sources restarts playback position and lookup state.
  useEffect(() => {
    setTime(0)
    setSeekSignal(null)
    setLookup(null)
  }, [source, activeVideoId])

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

  /** Play a library video: its group decides where learned words are filed. */
  function playLibraryVideo(video: LibraryVideo, categoryId: string): void {
    setProblem(null)
    setPlaylistId(null)
    setActiveVideoId(null)
    setAdHocTitle(null)
    // Keep the user-chosen library name: learned words file under it, not
    // under the live YouTube title (which may differ or change).
    setPlaying({ groupId: video.groupId, categoryId, videoId: video.videoId, title: video.title })
    setSource({ kind: 'youtube', videoId: video.videoId })
    setTab('player')
  }

  /** Play a playlist video ad-hoc: words file under the playlist's title. */
  function playPlaylistVideo(videoId: string, title: string): void {
    setProblem(null)
    setPlaying(null)
    setAdHocTitle(title)
    setSource({ kind: 'none' })
    setActiveVideoId(videoId)
    setTab('player')
  }

  function loadLink(): void {    const parsed = parseVideoLink(link)
    setProblem(null)
    setPlaylistId(null)
    setActiveVideoId(null)
    setAdHocTitle(null)
    setPlaying(null)
    if (parsed.kind === 'video') {
      setSource({ kind: 'youtube', videoId: parsed.videoId })
    } else if (parsed.kind === 'playlist') {
      setSource({ kind: 'none' })
      setPlaylistId(parsed.playlistId)
      setPlaylistLink(link)
      setPlaylistProblem(null)
      setLink('')
      setTab('playlists')
    } else {
      setProblem('That does not look like a YouTube link. Paste a video or playlist URL.')
    }
  }

  /** Load a playlist URL from the Playlists tab input. */
  function loadPlaylistLink(): void {
    const parsed = parseVideoLink(playlistLink)
    setPlaylistProblem(null)
    if (parsed.kind === 'playlist') {
      setProblem(null)
      setSource({ kind: 'none' })
      setActiveVideoId(null)
      setAdHocTitle(null)
      setPlaying(null)
      setPlaylistId(parsed.playlistId)
    } else if (parsed.kind === 'video') {
      setPlaylistProblem('That looks like a single video — paste it in the Player tab instead.')
    } else {
      setPlaylistProblem('That does not look like a YouTube playlist link. Paste a playlist URL.')
    }
  }

  /** Open a saved playlist for browsing without disturbing the Player. */
  function openSavedPlaylist(playlistIdToOpen: string): void {
    setPlaylistProblem(null)
    setProblem(null)
    setSource({ kind: 'none' })
    setActiveVideoId(null)
    setAdHocTitle(null)
    setPlaying(null)
    setPlaylistId(playlistIdToOpen)
  }

  /** Pasted subtitles for a video YouTube keeps locked: study without a player. */
  function loadPasted(): void {
    try {
      const cues = parseSubtitleFile(pastedText)
      if (source.kind === 'upload' && source.videoUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(source.videoUrl)
      }
      setSource({ kind: 'upload', name: 'Pasted subtitles', videoUrl: null, cues })
      setPlaying(null)
      setPlaylistId(null)
      setActiveVideoId(null)
      setPasting(false)
      setPastedText('')
      setProblem(null)
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Those subtitles could not be read.')
    }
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
    setPlaylistId(null)
    setActiveVideoId(null)
    setPlaying(null)
    const video = pendingVideo
    void readUploadText(subtitleFile)
      .then((text) => {
        const cues = parseSubtitleFile(text)
        if (source.kind === 'upload' && source.videoUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(source.videoUrl)
        }
        setSource({ kind: 'upload', name: video.file.name, videoUrl: video.url, cues })
        pendingVideoRef.current = null
        setPendingVideoName(null)
      })
      .catch((error: unknown) => {
        setProblem(error instanceof Error ? error.message : 'That subtitle file could not be read.')
      })
  }

  const { resolveVideoSection } = useVideoSection()

  const handleLookup = useCallback(
    (selection: string, sentence: string) => {
      // The section resolves first so the word files under the video's name.
      void (async () => {
        const title =
          playing?.title ??
          adHocTitle ??
          (source.kind === 'youtube'
            ? (captionsQuery.data?.title ?? 'Video words')
            : source.kind === 'upload'
              ? source.name
              : 'Video words')
        const dest = await resolveVideoSection({
          groupId: playing?.groupId ?? null,
          categoryId: playing?.categoryId ?? null,
          title,
        })
        setLookup({
          selection,
          sentence,
          sectionIds: dest ? [dest.sectionId] : [],
          sectionName: dest?.sectionName,
        })
      })()
    },
    [resolveVideoSection, playing, source, captionsQuery.data],
  )

  const handleExplainPersian = useCallback(
    async (word: string, selection: string, sentence: string): Promise<PersianResult> => {
      // Queue cache is keyed by the tapped surface form; the AI request carries
      // the recombined infinitive so trennbar verbs translate correctly.
      dispatch(persianLoading({ surface: word, sentence }))
      try {
        const answer = await generatePersianOnly({
          selection,
          context: sentence,
          model: defaultModel,
        }).unwrap()
        if (!answer.persian) {
          dispatch(persianFailed({ surface: word, sentence }))
          return emptyPersianResult()
        }
        const persianNote = typeof answer.persianNote === 'string' ? answer.persianNote : null
        dispatch(persianReady({ surface: word, persian: answer.persian, persianNote, sentence }))
        return { persian: answer.persian, persianNote, error: null }
      } catch (error) {
        dispatch(persianFailed({ surface: word, sentence }))
        return { persian: null, persianNote: null, error: persianErrorMessage(error) }
      }
    },
    [dispatch, generatePersianOnly, defaultModel],
  )

  const handleQueue = useCallback(
    (surface: string, sentence: string, tapped?: { infinitive: string; particle: string } | null) => {
      const title =
        playing?.title ??
        adHocTitle ??
        (source.kind === 'youtube'
          ? (captionsQuery.data?.title ?? null)
          : source.kind === 'upload'
            ? source.name
            : null)
      const normalized = surface.toLowerCase()
      const existing = queue.find(
        (item) => item.surface.toLowerCase() === normalized && item.sentence === sentence,
      )
      if (!existing && queue.length >= queueLimit) {
        setQueueFull(true)
        return
      }
      setQueueFull(false)
      if (existing) return
      // Prefer the tap-time detection: it saw the cue line break, which the
      // joined sentence alone no longer carries.
      const detected = detectSeparableVerb(surface, sentence)
      const infinitive =
        tapped && tapped.infinitive.toLowerCase() !== normalized
          ? tapped.infinitive
          : detected && detected.infinitive.toLowerCase() !== normalized
            ? detected.infinitive
            : null
      const particle = tapped?.particle ?? detected?.particle ?? null
      dispatch(
        enqueue({
          surface,
          sentence,
          videoId: youtubeId,
          videoTitle: title,
          time,
          groupId: playing?.groupId ?? null,
          categoryId: playing?.categoryId ?? null,
          infinitive,
          particle,
        }),
      )
    },
    [dispatch, source, captionsQuery.data, youtubeId, time, playing, queue, queueLimit],
  )

  const cues: CaptionCue[] | null =
    source.kind === 'upload' ? source.cues : (captionsQuery.data?.track.cues ?? null)
  const title =
    source.kind === 'upload'
      ? source.name
      : (playing?.title ?? adHocTitle ?? captionsQuery.data?.title ?? 'YouTube video')
  const captionsError = (() => {
    const error = captionsQuery.error as { data?: { error?: unknown; message?: unknown } } | undefined
    const detail = error?.data?.error ?? error?.data?.message
    return typeof detail === 'string' ? detail : null
  })()

  return (
    <>
      <PageHeader
        title="Watch"
        description="Learn German from videos with tappable subtitles."
      />

      <Tabs.Root
        value={tab}
        onValueChange={(value) =>
          setTab(value === 'playlists' ? 'playlists' : value === 'player' ? 'player' : 'videos')
        }
      >
        <Tabs.List
          aria-label="Watch sections"
          className="flex flex-wrap gap-1 rounded-control border border-border bg-surface-2 p-1"
        >
          <Tabs.Trigger
            value="videos"
            className="rounded-control px-3 py-2 text-sm font-semibold data-[state=active]:bg-surface data-[state=active]:shadow-card"
          >
            My videos
          </Tabs.Trigger>
          <Tabs.Trigger
            value="playlists"
            className="rounded-control px-3 py-2 text-sm font-semibold data-[state=active]:bg-surface data-[state=active]:shadow-card"
          >
            Playlists
          </Tabs.Trigger>
          <Tabs.Trigger
            value="player"
            className="rounded-control px-3 py-2 text-sm font-semibold data-[state=active]:bg-surface data-[state=active]:shadow-card"
          >
            Player
          </Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content value="videos" className="focus:outline-none">
          <VideoLibrary onPlay={playLibraryVideo} />
        </Tabs.Content>

        <Tabs.Content value="playlists" className="focus:outline-none">
          <section className="card mt-3" aria-label="Playlist source">
            <div className="flex flex-col gap-2">
              <TextField
                label="Playlist link"
                value={playlistLink}
                placeholder="Paste a YouTube playlist URL…"
                onChange={setPlaylistLink}
              />
              <button type="button" className="btn btn-primary w-full" onClick={loadPlaylistLink}>
                <LinkIcon size={18} weight="bold" />
                Load playlist
              </button>
            </div>
            {playlistProblem && (
              <p role="alert" className="mt-3 text-base text-danger">
                {playlistProblem}
              </p>
            )}
          </section>

          {playlistId && (
            <>
              <PlaylistPanel playlistId={playlistId} onPlay={playPlaylistVideo} />
              <button
                type="button"
                className="btn btn-ghost mt-3 min-h-9 px-2 text-sm"
                onClick={() => setPlaylistId(null)}
              >
                Close playlist
              </button>
            </>
          )}

          {(savedPlaylists?.playlists?.length ?? 0) > 0 && (
            <section className="card mt-3" aria-label="Saved playlists">
              <h2 className="text-lg font-bold">Saved playlists</h2>
              <ul className="mt-2 space-y-1.5">
                {savedPlaylists?.playlists.map((saved) => (
                  <li
                    key={saved.id}
                    className="flex min-w-0 items-center gap-2 rounded-control border border-border px-3 py-2"
                  >
                    <button
                      type="button"
                      className="min-w-0 flex-1 truncate text-left text-md font-semibold hover:underline"
                      onClick={() => openSavedPlaylist(saved.playlistId)}
                    >
                      {saved.title}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost min-h-9 shrink-0 px-2 text-sm"
                      aria-label={`Remove ${saved.title} from saved playlists`}
                      onClick={() => {
                        void deletePlaylist(saved.id)
                      }}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {!playlistId && (savedPlaylists?.playlists?.length ?? 0) === 0 && (
            <div className="mt-3">
              <EmptyState icon={LinkIcon} title="No playlists yet">
                Paste a YouTube playlist link above — browse it, save it, and import videos into
                your library.
              </EmptyState>
            </div>
          )}
        </Tabs.Content>

        <Tabs.Content value="player" className="focus:outline-none">
      <section className="card mt-3" aria-label="Video source">
        <div className="flex flex-col gap-2">
          <TextField
            label="YouTube link"
            value={link}
            placeholder="Paste a video or playlist URL…"
            onChange={setLink}
          />
          <button type="button" className="btn btn-primary w-full" onClick={loadLink}>
            <LinkIcon size={18} weight="bold" />
            Load video
          </button>
        </div>
        <div className="mt-3 border-t border-border pt-3">
          <p className="muted-label mb-2">Or upload your own</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="btn btn-outline flex-1 cursor-pointer">
              <UploadSimple size={18} weight="bold" />
              {pendingVideoName ?? 'Video file'}
              <input
                type="file"
                accept="video/*"
                className="hidden"
                aria-label="Video file"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null
                  event.target.value = ''
                  if (!file) return
                  if (pendingVideoRef.current) URL.revokeObjectURL(pendingVideoRef.current.url)
                  pendingVideoRef.current = { file, url: URL.createObjectURL(file) }
                  setPendingVideoName(file.name)
                  setProblem('Video picked — now add its subtitle file.')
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
        </div>
        {problem && (
          <p role="alert" className="mt-3 text-base text-danger">
            {problem}
          </p>
        )}
      </section>

      {(source.kind !== 'none' || youtubeId) && (
        <section className="mt-3" aria-label="Player">
          {youtubeId && captionsQuery.isLoading && (
            <div className="card flex justify-center py-10">
              <Spinner size={28} />
            </div>
          )}
          {youtubeId && captionsQuery.error && (
            <div className="card">
              <p className="text-md font-semibold">The subtitles could not be loaded.</p>
              <p className="mt-1 text-base text-muted">
                {captionsError || 'The video may be private or have no German subtitles.'}
              </p>
              <div className="mt-3 border-t border-border pt-3">
                <button
                  type="button"
                  className="btn btn-ghost min-h-9 px-2 text-sm"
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
                  </div>
                )}
              </div>
            </div>
          )}
          {source.kind === 'upload' && (
            <VideoFullscreen label={title}>
              <div className="relative">
                {source.videoUrl && (
                  <UploadPlayer
                    src={source.videoUrl}
                    onTime={setTime}
                    seekSignal={seekSignal}
                    paused={bubbleOpen}
                  />
                )}
                {subtitleMode === 'overlay' && (
                  <SubtitleView
                    cues={cues ?? []}
                    time={time}
                    mode="overlay"
                    lines={subtitleLines}
                    tap={subtitleTap}
                    onLookup={handleLookup}
                    onQueue={handleQueue}
                    onExplainPersian={handleExplainPersian}
                    onSeek={seekTo}
                    openBubbleKey={openBubbleKey}
                    onBubbleKeyChange={setOpenBubbleKey}
                  />
                )}
              </div>
              {(subtitleMode === 'lines' || !source.videoUrl) && cues && (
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
                />
              )}
            </VideoFullscreen>
          )}
          {source.kind === 'upload' && <h2 className="mt-3 text-lg font-bold">{title}</h2>}
          {youtubeId && captionsQuery.data && !captionsQuery.error && (
            <>
              <VideoFullscreen label={title}>
                <div className="relative">
                  <YouTubePlayer
                    videoId={youtubeId}
                    seekSignal={seekSignal}
                    onTime={setTime}
                    paused={bubbleOpen}
                  />
                  {subtitleMode === 'overlay' && cues && (
                    <SubtitleView
                      cues={cues}
                      time={time}
                      mode="overlay"
                      lines={subtitleLines}
                      tap={subtitleTap}
                      onLookup={handleLookup}
                      onQueue={handleQueue}
                      onExplainPersian={handleExplainPersian}
                      onSeek={seekTo}
                      openBubbleKey={openBubbleKey}
                      onBubbleKeyChange={setOpenBubbleKey}
                    />
                  )}
                </div>
                {subtitleMode === 'lines' && cues && (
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
                  />
                )}
              </VideoFullscreen>
              <h2 className="mt-3 text-lg font-bold">{title}</h2>
            </>
          )}
        </section>
      )}

      {source.kind === 'none' && !youtubeId && (
        <div className="mt-3">
          <EmptyState
            icon={LinkIcon}
            title="No video yet"
          >
            Paste a YouTube link above — the app fetches its German subtitles — or
            upload a video with its subtitle file.
          </EmptyState>
        </div>
      )}

      {queueFull && (
        <p role="status" className="card mt-3 text-base text-muted">
          The queue is full ({queueLimit} words) — clear it below or raise the limit in
          Settings → Video.
        </p>
      )}

      <QueuePanel />
        </Tabs.Content>
      </Tabs.Root>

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
          sectionIds={lookup.sectionIds}
          sectionName={lookup.sectionName}
          saveLabel="Save to library"
          onSaved={() => setLookup(null)}
        />
      )}
    </>
  )
}
