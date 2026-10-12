import { useCallback, useEffect, useRef, useState } from 'react'
import { ClockCounterClockwise, Link as LinkIcon, UploadSimple } from '@phosphor-icons/react'
import type { CaptionCue } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { PageHeader } from '../../components/ui/PageHeader'
import { TextField } from '../../components/ui/FormField'
import { Spinner } from '../../components/ui/Spinner'
import { EmptyState } from '../../components/ui/EmptyState'
import { parseSubtitleFile, parseVideoLink } from '../../lib/captions'
import { AiDialog } from '../ai/AiDialog'
import { useGetCaptionsQuery, useGetPlaylistQuery } from '../api/apiSlice'
import { QueuePanel } from './QueuePanel'
import { SubtitleView } from './SubtitleView'
import { UploadPlayer } from './UploadPlayer'
import { YouTubePlayer } from './YouTubePlayer'
import { enqueue } from './queueSlice'

type Source =
  | { kind: 'none' }
  | { kind: 'youtube'; videoId: string }
  | { kind: 'upload'; name: string; videoUrl: string; cues: CaptionCue[] }

interface RecentVideo {
  videoId: string
  title: string
}

const RECENTS_KEY = 'wortschatz.watchRecents.v1'
const MAX_RECENTS = 8

/** FileReader text read: works in every browser and in jsdom, unlike Blob.text(). */
function readUploadText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(new Error('That subtitle file could not be read.'))
    reader.readAsText(file)
  })
}

function loadRecents(): RecentVideo[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENTS_KEY) ?? '[]') as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (item): item is RecentVideo =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as RecentVideo).videoId === 'string',
      )
      .slice(0, MAX_RECENTS)
  } catch {
    return []
  }
}

/** Learn from videos: YouTube captions (cached) or an uploaded subtitle file. */
export default function WatchPage() {
  const dispatch = useAppDispatch()
  const subtitleMode = useAppSelector((state) => state.settings.subtitleMode)
  const subtitleLines = useAppSelector((state) => state.settings.subtitleLines)

  const [link, setLink] = useState('')
  const [source, setSource] = useState<Source>({ kind: 'none' })
  const [playlistId, setPlaylistId] = useState<string | null>(null)
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null)
  // A ref, not state: the subtitle picker reads it in the same tick.
  const pendingVideoRef = useRef<{ file: File; url: string } | null>(null)
  const [pendingVideoName, setPendingVideoName] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [time, setTime] = useState(0)
  const [seekSignal, setSeekSignal] = useState<{ time: number; nonce: number } | null>(null)
  const [lookup, setLookup] = useState<{ selection: string; sentence: string } | null>(null)
  const [recents, setRecents] = useState<RecentVideo[]>(loadRecents)

  const youtubeId = source.kind === 'youtube' ? source.videoId : activeVideoId
  const captionsQuery = useGetCaptionsQuery(youtubeId ?? '', { skip: !youtubeId })
  const playlistQuery = useGetPlaylistQuery(playlistId ?? '', { skip: !playlistId })

  // Switching sources restarts playback position and lookup state.
  useEffect(() => {
    setTime(0)
    setSeekSignal(null)
    setLookup(null)
  }, [source, activeVideoId])

  // Revoke uploaded file URLs when they are replaced.
  useEffect(() => {
    if (source.kind !== 'upload') return
    const { videoUrl } = source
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

  useEffect(() => {
    const data = captionsQuery.data
    if (!data) return
    setRecents((prev) => {
      if (prev[0]?.videoId === data.videoId) return prev
      const next = [{ videoId: data.videoId, title: data.title }, ...prev].slice(0, MAX_RECENTS)
      try {
        localStorage.setItem(RECENTS_KEY, JSON.stringify(next))
      } catch {
        /* private mode */
      }
      return next
    })
  }, [captionsQuery.data])

  function loadLink(): void {
    const parsed = parseVideoLink(link)
    setProblem(null)
    setPlaylistId(null)
    setActiveVideoId(null)
    if (parsed.kind === 'video') {
      setSource({ kind: 'youtube', videoId: parsed.videoId })
    } else if (parsed.kind === 'playlist') {
      setSource({ kind: 'none' })
      setPlaylistId(parsed.playlistId)
    } else {
      setProblem('That does not look like a YouTube link. Paste a video or playlist URL.')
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
    const video = pendingVideo
    void readUploadText(subtitleFile)
      .then((text) => {
        const cues = parseSubtitleFile(text)
        if (source.kind === 'upload' && source.videoUrl.startsWith('blob:')) {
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

  const handleLookup = useCallback((selection: string, sentence: string) => {
    setLookup({ selection, sentence })
  }, [])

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
        }),
      )
    },
    [dispatch, source, captionsQuery.data, youtubeId, time],
  )

  const cues: CaptionCue[] | null =
    source.kind === 'upload' ? source.cues : (captionsQuery.data?.track.cues ?? null)
  const title =
    source.kind === 'upload' ? source.name : (captionsQuery.data?.title ?? 'YouTube video')
  const captionsError = (() => {
    const error = captionsQuery.error as { data?: { message?: unknown } } | undefined
    return typeof error?.data?.message === 'string' ? error.data.message : null
  })()

  return (
    <>
      <PageHeader
        title="Watch"
        description="Learn German from videos with tappable subtitles."
      />

      <section className="card" aria-label="Video source">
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

      {recents.length > 0 && source.kind === 'none' && !playlistId && (
        <section className="card mt-3" aria-label="Recently watched">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <ClockCounterClockwise size={20} weight="bold" />
            Recently watched
          </h2>
          <ul className="mt-2 space-y-1.5">
            {recents.map((recent) => (
              <li key={recent.videoId}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-control border border-border px-3 py-2 text-left text-md hover:border-accent"
                  onClick={() => {
                    setProblem(null)
                    setSource({ kind: 'youtube', videoId: recent.videoId })
                  }}
                >
                  <span className="min-w-0 flex-1 truncate">{recent.title}</span>
                </button>
              </li>
            ))}
          </ul>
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
            </div>
          )}
          {source.kind === 'upload' && (
            <>
              <div className="relative">
                <UploadPlayer
                  src={source.videoUrl}
                  onTime={setTime}
                  seekSignal={seekSignal}
                />
                {subtitleMode === 'overlay' && (
                  <SubtitleView
                    cues={cues ?? []}
                    time={time}
                    mode="overlay"
                    lines={subtitleLines}
                    onLookup={handleLookup}
                    onQueue={handleQueue}
                    onSeek={(next) => setSeekSignal({ time: next, nonce: Date.now() })}
                  />
                )}
              </div>
              <h2 className="mt-3 text-lg font-bold">{title}</h2>
              {subtitleMode === 'lines' && cues && (
                <SubtitleView
                  cues={cues}
                  time={time}
                  mode="lines"
                  lines={subtitleLines}
                  onLookup={handleLookup}
                  onQueue={handleQueue}
                  onSeek={(next) => setSeekSignal({ time: next, nonce: Date.now() })}
                />
              )}
            </>
          )}
          {youtubeId && captionsQuery.data && !captionsQuery.error && (
            <>
              <div className="relative">
                <YouTubePlayer
                  videoId={youtubeId}
                  onTime={setTime}
                  seekSignal={seekSignal}
                />
                {cues && subtitleMode === 'overlay' && (
                  <SubtitleView
                    cues={cues}
                    time={time}
                    mode="overlay"
                    lines={subtitleLines}
                    onLookup={handleLookup}
                    onQueue={handleQueue}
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
                  onLookup={handleLookup}
                  onQueue={handleQueue}
                  onSeek={(next) => setSeekSignal({ time: next, nonce: Date.now() })}
                />
              )}
            </>
          )}
        </section>
      )}

      {source.kind === 'none' && !playlistId && recents.length === 0 && (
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
          saveLabel="Save to library"
          onSaved={() => setLookup(null)}
        />
      )}
    </>
  )
}
