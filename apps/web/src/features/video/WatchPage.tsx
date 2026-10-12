import { useCallback, useEffect, useRef, useState } from 'react'
import * as Tabs from '@radix-ui/react-tabs'
import { Link as LinkIcon, UploadSimple } from '@phosphor-icons/react'
import type { CaptionCue, LibraryVideo } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { PageHeader } from '../../components/ui/PageHeader'
import { TextArea, TextField } from '../../components/ui/FormField'
import { Spinner } from '../../components/ui/Spinner'
import { EmptyState } from '../../components/ui/EmptyState'
import { parseSubtitleFile, parseVideoLink } from '../../lib/captions'
import { AiDialog } from '../ai/AiDialog'
import { useGenerateWordsMutation, useGetCaptionsQuery, useGetPlaylistQuery } from '../api/apiSlice'
import { QueuePanel } from './QueuePanel'
import { SubtitleView } from './SubtitleView'
import { UploadPlayer } from './UploadPlayer'
import { useVideoSection } from './useVideoSection'
import { VideoLibrary } from './VideoLibrary'
import { YouTubePlayer } from './YouTubePlayer'
import { enqueue } from './queueSlice'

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
  const [generatePersian] = useGenerateWordsMutation()

  const [link, setLink] = useState('')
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
  /** YouTube itself refused playback: show offline paths instead of a dead frame. */
  const [playerFailed, setPlayerFailed] = useState(false)
  const [tab, setTab] = useState<'player' | 'videos'>('player')
  /** Library shelf of the playing video; null means ad-hoc (My Videos at save). */
  const [playing, setPlaying] = useState<{ groupId: string; categoryId: string } | null>(null)

  const youtubeId = source.kind === 'youtube' ? source.videoId : activeVideoId
  const captionsQuery = useGetCaptionsQuery(youtubeId ?? '', { skip: !youtubeId })
  const playlistQuery = useGetPlaylistQuery(playlistId ?? '', { skip: !playlistId })

  // Switching sources restarts playback position and lookup state.
  useEffect(() => {
    setTime(0)
    setSeekSignal(null)
    setLookup(null)
    setPlayerFailed(false)
  }, [source, activeVideoId])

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
    setPlaying({ groupId: video.groupId, categoryId })
    setSource({ kind: 'youtube', videoId: video.videoId })
    setTab('player')
  }

  function loadLink(): void {    const parsed = parseVideoLink(link)
    setProblem(null)
    setPlaylistId(null)
    setActiveVideoId(null)
    setPlaying(null)
    if (parsed.kind === 'video') {
      setSource({ kind: 'youtube', videoId: parsed.videoId })
    } else if (parsed.kind === 'playlist') {
      setSource({ kind: 'none' })
      setPlaylistId(parsed.playlistId)
    } else {
      setProblem('That does not look like a YouTube link. Paste a video or playlist URL.')
    }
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
          source.kind === 'youtube'
            ? (captionsQuery.data?.title ?? 'Video words')
            : source.kind === 'upload'
              ? source.name
              : 'Video words'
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
    async (surface: string, sentence: string): Promise<string | null> => {
      try {
        const answer = await generatePersian({
          task: 'meaning_for_selection',
          selection: surface,
          context: sentence,
        }).unwrap()
        const meanings = answer.words[0]?.meanings ?? []
        const main = meanings.find((meaning) => meaning.isMain) ?? meanings[0]
        return main?.persian ?? null
      } catch {
        return null
      }
    },
    [generatePersian],
  )

  const handleQueue = useCallback(
    (surface: string, sentence: string) => {
      const title =
        source.kind === 'youtube'
          ? (captionsQuery.data?.title ?? null)
          : source.kind === 'upload'
            ? source.name
            : null
      dispatch(
        enqueue({
          surface,
          sentence,
          videoId: youtubeId,
          videoTitle: title,
          time,
          groupId: playing?.groupId ?? null,
          categoryId: playing?.categoryId ?? null,
        }),
      )
    },
    [dispatch, source, captionsQuery.data, youtubeId, time, playing],
  )

  const cues: CaptionCue[] | null =
    source.kind === 'upload' ? source.cues : (captionsQuery.data?.track.cues ?? null)
  const title =
    source.kind === 'upload' ? source.name : (captionsQuery.data?.title ?? 'YouTube video')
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

      <Tabs.Root value={tab} onValueChange={(value) => setTab(value === 'videos' ? 'videos' : 'player')}>
        <Tabs.List
          aria-label="Watch sections"
          className="flex flex-wrap gap-1 rounded-control border border-border bg-surface-2 p-1"
        >
          <Tabs.Trigger
            value="player"
            className="rounded-control px-3 py-2 text-sm font-semibold data-[state=active]:bg-surface data-[state=active]:shadow-card"
          >
            Player
          </Tabs.Trigger>
          <Tabs.Trigger
            value="videos"
            className="rounded-control px-3 py-2 text-sm font-semibold data-[state=active]:bg-surface data-[state=active]:shadow-card"
          >
            My videos
          </Tabs.Trigger>
        </Tabs.List>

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

      {playlistId && (
        <section className="card mt-3" aria-label="Playlist">
          <h2 className="text-lg font-bold">Playlist</h2>
          {playlistQuery.isLoading && (
            <div className="flex justify-center py-6">
              <Spinner size={24} />
            </div>
          )}
          {playlistQuery.data && playlistQuery.data.videos.length === 0 && (
            <p className="mt-2 text-base text-muted">That playlist has no playable videos.</p>
          )}
          {playlistQuery.data && playlistQuery.data.videos.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {playlistQuery.data.videos.map((video) => (
                <li key={video.videoId}>
                  <button
                    type="button"
                    className={[
                      'flex w-full items-center gap-2 rounded-control border px-3 py-2 text-left text-md',
                      activeVideoId === video.videoId
                        ? 'border-accent bg-accent-soft/40'
                        : 'border-border hover:border-accent',
                    ].join(' ')}
                    onClick={() => {
                      setSource({ kind: 'none' })
                      setActiveVideoId(video.videoId)
                    }}
                  >
                    <span className="min-w-0 flex-1 truncate">{video.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {playlistQuery.error && (
            <p role="alert" className="mt-2 text-base text-danger">
              That playlist could not be read. Try its videos one by one.
            </p>
          )}
        </section>
      )}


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
            <>
              <div className="relative">
                {source.videoUrl && (
                  <UploadPlayer
                    src={source.videoUrl}
                    onTime={setTime}
                    seekSignal={seekSignal}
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
                    onSeek={(next) => setSeekSignal({ time: next, nonce: Date.now() })}
                  />
                )}
              </div>
              <h2 className="mt-3 text-lg font-bold">{title}</h2>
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
                  onSeek={(next) => setSeekSignal({ time: next, nonce: Date.now() })}
                />
              )}
            </>
          )}
          {youtubeId && captionsQuery.data && !captionsQuery.error && (
            <>
              <div className="relative">
                {playerFailed ? (
                  <div className="card flex flex-col items-center gap-2 py-10 text-center">
                    <p className="text-md font-semibold">This video will not play here.</p>
                    <p className="text-sm text-muted">
                      YouTube blocked playback — your network may filter it, or embedding
                      is disabled. Your subtitles below still work, or upload the video
                      with its subtitle file to watch it here.
                    </p>
                  </div>
                ) : (
                  <YouTubePlayer
                    videoId={youtubeId}
                    onTime={setTime}
                    seekSignal={seekSignal}
                    onError={() => setPlayerFailed(true)}
                  />
                )}
                {cues && subtitleMode === 'overlay' && (
                  <SubtitleView
                    cues={cues}
                    time={time}
                    mode="overlay"
                    lines={subtitleLines}
                    tap={subtitleTap}
                    onLookup={handleLookup}
                    onQueue={handleQueue}
                    onExplainPersian={handleExplainPersian}
                    onSeek={(next) => setSeekSignal({ time: next, nonce: Date.now() })}
                  />
                )}
              </div>
              <h2 className="mt-3 text-lg font-bold">{title}</h2>
              {cues && subtitleMode === 'lines' && (
                <SubtitleView
                  cues={cues}
                  time={time}
                  mode="lines"
                  lines={subtitleLines}
                  tap={subtitleTap}
                  onLookup={handleLookup}
                  onQueue={handleQueue}
                  onExplainPersian={handleExplainPersian}
                  onSeek={(next) => setSeekSignal({ time: next, nonce: Date.now() })}
                />
              )}
            </>
          )}
        </section>
      )}

      {source.kind === 'none' && !playlistId && (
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

      <QueuePanel />
        </Tabs.Content>

        <Tabs.Content value="videos" className="focus:outline-none">
          <VideoLibrary onPlay={playLibraryVideo} />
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
