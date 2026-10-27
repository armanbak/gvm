import { useEffect, useRef, useState } from 'react'
import { Play } from '@phosphor-icons/react'

interface YouTubePlayerProps {
  videoId: string
  /** Bump `nonce` to seek; the player seeks without reloading. */
  seekSignal: { time: number; nonce: number } | null
  /** Real playback position in seconds, polled from the player (~4Hz). */
  onTime?: (time: number) => void
  /** True while the video is actually playing (pauses stop subtitle drift). */
  onPlayingChange?: (playing: boolean) => void
  /** While true the video stays paused (e.g. a Persian bubble is open). */
  paused?: boolean
  /** Resume point in seconds, applied when the player becomes ready. */
  startSeconds?: number
  /** Fired once by the IFrame API when playback reaches the end. */
  onEnded?: () => void
}

interface YTPlayer {
  getCurrentTime: () => number
  seekTo: (seconds: number, allowSeekAhead: boolean) => void
  loadVideoById: (videoId: string) => void
  pauseVideo?: () => void
  playVideo?: () => void
  destroy: () => void
}

interface YTNamespace {
  Player: new (
    element: HTMLIFrameElement,
    options: {
      host?: string
      events?: {
        onReady?: () => void
        onStateChange?: (event: { data: number }) => void
        onError?: () => void
      }
    },
  ) => YTPlayer
  PlayerState: { PLAYING: number; PAUSED: number; ENDED: number }
}

declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

let apiPromise: Promise<YTNamespace> | null = null

/** Loads the IFrame API once; resolves when `window.YT.Player` is ready. */
function loadYouTubeApi(): Promise<YTNamespace> {
  if (typeof window !== 'undefined' && window.YT?.Player) {
    return Promise.resolve(window.YT)
  }
  if (!apiPromise) {
    apiPromise = new Promise<YTNamespace>((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady
      window.onYouTubeIframeAPIReady = () => {
        previous?.()
        if (window.YT?.Player) resolve(window.YT)
        else reject(new Error('YouTube API did not load.'))
      }
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src="https://www.youtube.com/iframe_api"]',
      )
      if (!existing) {
        const script = document.createElement('script')
        script.src = 'https://www.youtube.com/iframe_api'
        script.async = true
        script.onerror = () => {
          apiPromise = null
          reject(new Error('YouTube API did not load.'))
        }
        document.head.appendChild(script)
      }
      // If the script was already in the document, the global callback fires it.
      window.setTimeout(() => {
        if (window.YT?.Player) resolve(window.YT)
      }, 4000)
    })
    // Allow a retry after failure instead of caching a rejection forever.
    void apiPromise.catch(() => {
      apiPromise = null
    })
  }
  return apiPromise
}

/**
 * YouTube embed driven by the IFrame Player API so subtitles follow the real
 * playback position (play/pause/seek/buffering included). The thumbnail
 * facade stays: no API script or iframe exists until the reader taps play.
 */
export function YouTubePlayer({
  videoId,
  seekSignal,
  onTime,
  onPlayingChange,
  paused = false,
  startSeconds = 0,
  onEnded,
}: YouTubePlayerProps) {
  const [started, setStarted] = useState(false)
  const [thumbFailed, setThumbFailed] = useState(false)
  const [failed, setFailed] = useState(false)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const playerRef = useRef<YTPlayer | null>(null)
  // Remembers whether playback was running when the pause arrived, so closing
  // the bubble resumes only what was actually playing.
  const playingRef = useRef(false)
  const autoResumeRef = useRef(false)
  const onTimeRef = useRef(onTime)
  const onPlayingChangeRef = useRef(onPlayingChange)
  const onEndedRef = useRef(onEnded)
  const startSecondsRef = useRef(startSeconds)
  onTimeRef.current = onTime
  onPlayingChangeRef.current = onPlayingChange
  onEndedRef.current = onEnded
  startSecondsRef.current = startSeconds

  useEffect(() => {
    // Once the frame exists, a new video keeps using it (related/autoplay).
    // An unstarted facade stays a facade until the reader taps play.
    setThumbFailed(false)
    setFailed(false)
  }, [videoId])

  // A new video in an existing player: load it without remounting.
  useEffect(() => {
    if (started && playerRef.current) {
      try {
        playerRef.current.loadVideoById(videoId)
      } catch {
        /* player not ready yet; the fresh instance loads the right video */
      }
    }
  }, [videoId, started])

  // Seeks go through the player API — no iframe reload, no re-buffer.
  useEffect(() => {
    if (seekSignal && playerRef.current) {
      try {
        playerRef.current.seekTo(Math.max(0, seekSignal.time), true)
        onTimeRef.current?.(Math.max(0, seekSignal.time))
      } catch {
        /* not ready yet; the next poll corrects the clock */
      }
    }
  }, [seekSignal])

  useEffect(() => {
    if (!started || !iframeRef.current) return
    let cancelled = false
    let pollId = 0
    const iframe = iframeRef.current

    function startPolling(player: YTPlayer): void {
      window.clearInterval(pollId)
      pollId = window.setInterval(() => {
        if (cancelled) return
        try {
          const current = player.getCurrentTime()
          if (Number.isFinite(current)) onTimeRef.current?.(current)
        } catch {
          /* frame blocked or tearing down — stay quiet */
        }
      }, 250)
    }

    void loadYouTubeApi()
      .then((yt) => {
        if (cancelled || !iframe.isConnected) return
        const player = new yt.Player(iframe, {
          host: 'https://www.youtube-nocookie.com',
          events: {
            onReady: () => {
              if (cancelled) return
              const resume = Math.max(0, startSecondsRef.current)
              if (resume > 1) {
                try {
                  player.seekTo(resume, true)
                  onTimeRef.current?.(resume)
                } catch {
                  /* the first poll will report the real position */
                }
              }
              startPolling(player)
            },
            onStateChange: (event) => {
              if (cancelled) return
              if (event.data === yt.PlayerState.ENDED) {
                onPlayingChangeRef.current?.(false)
                onEndedRef.current?.()
              }
              const playing = event.data === yt.PlayerState.PLAYING
              playingRef.current = playing
              onPlayingChangeRef.current?.(playing)
              // Snap the clock on every transition so pauses never drift.
              try {
                const current = player.getCurrentTime()
                if (Number.isFinite(current)) onTimeRef.current?.(current)
              } catch {
                /* ignore */
              }
            },
            onError: () => {
              if (!cancelled) {
                setFailed(true)
                onPlayingChangeRef.current?.(false)
              }
            },
          },
        })
        playerRef.current = player
        // Ready can precede onReady in cached/mock players; poll regardless.
        startPolling(player)
      })
      .catch(() => {
        // API script blocked (offline/filtered network): the plain iframe
        // underneath still plays; subtitles just won't auto-follow.
        if (!cancelled) setFailed(false)
      })

    return () => {
      cancelled = true
      window.clearInterval(pollId)
      try {
        playerRef.current?.destroy()
      } catch {
        /* already gone */
      }
      playerRef.current = null
    }
  }, [started, videoId])

  // A Persian bubble holds the video still while it is open, then hands
  // playback back — but only if it was playing when the bubble arrived.
  useEffect(() => {
    const player = playerRef.current
    if (paused) {
      autoResumeRef.current = playingRef.current
      if (playingRef.current) {
        try {
          player?.pauseVideo?.()
        } catch {
          /* frame tearing down */
        }
      }
    } else if (autoResumeRef.current) {
      autoResumeRef.current = false
      try {
        player?.playVideo?.()
      } catch {
        /* frame tearing down */
      }
    }
  }, [paused])

  if (!started) {
    return (
      <button
        type="button"
        className="relative block w-full overflow-hidden rounded-card border border-border"
        onClick={() => {
          setStarted(true)
          onTimeRef.current?.(Math.max(0, startSecondsRef.current))
        }}
        aria-label="Load the YouTube player"
      >
        {thumbFailed ? (
          <span className="flex aspect-video w-full flex-col items-center justify-center gap-2 bg-surface-2 text-muted">
            <Play size={28} weight="fill" />
            <span className="text-sm font-semibold">YouTube thumbnail blocked</span>
          </span>
        ) : (
          <img
            src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`}
            alt=""
            className="aspect-video w-full object-cover"
            loading="lazy"
            onError={() => setThumbFailed(true)}
          />
        )}
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/60 text-white">
            <Play size={28} weight="fill" />
          </span>
        </span>
      </button>
    )
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const resumeParam = startSeconds > 1 ? `&start=${Math.floor(startSeconds)}` : ''
  const src =
    `https://www.youtube-nocookie.com/embed/${videoId}` +
    `?enablejsapi=1&rel=0&cc_load_policy=0&playsinline=1${resumeParam}` +
    (origin ? `&origin=${encodeURIComponent(origin)}` : '')

  return (
    <div className="overflow-hidden rounded-card border border-border">
      <iframe
        ref={iframeRef}
        src={src}
        title="YouTube video"
        className="aspect-video w-full"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
      {failed && (
        <p role="alert" className="bg-surface-2 px-3 py-2 text-sm text-muted">
          YouTube reported this video cannot be embedded here — it may be restricted. Subtitles
          stay readable below.
        </p>
      )}
    </div>
  )
}
