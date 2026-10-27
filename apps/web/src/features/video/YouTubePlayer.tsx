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
  /** Make the frame fill its (possibly fullscreen) stage. */
  fill?: boolean
  /** Desired playback speed; reapplied after a new video loads. */
  playbackRate?: number
  onPlaybackRateChange?: (rate: number) => void
  /** Desired quality (`auto` or a YouTube level); best effort by API design. */
  quality?: string
  onQualityChange?: (quality: string) => void
  /** Quality levels YouTube reports for this video (`[]` when unavailable). */
  onQualitiesChange?: (qualities: string[]) => void
}

interface YTPlayer {
  getCurrentTime: () => number
  seekTo: (seconds: number, allowSeekAhead: boolean) => void
  loadVideoById: (videoId: string) => void
  pauseVideo?: () => void
  playVideo?: () => void
  destroy: () => void
  getPlaybackRate?: () => number
  setPlaybackRate?: (rate: number) => void
  getAvailableQualityLevels?: () => string[]
  getPlaybackQuality?: () => string
  setPlaybackQuality?: (quality: string) => void
  unloadModule?: (module: string) => void
  setOption?: (module: string, option: string, value: unknown) => void
}

interface YTNamespace {
  Player: new (
    element: HTMLIFrameElement,
    options: {
      host?: string
      events?: {
        onReady?: () => void
        onStateChange?: (event: { data: number }) => void
        onPlaybackRateChange?: (event: { data: number }) => void
        onPlaybackQualityChange?: (event: { data: string }) => void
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
  fill = false,
  playbackRate = 1,
  onPlaybackRateChange,
  quality = 'auto',
  onQualityChange,
  onQualitiesChange,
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
  const playbackRateRef = useRef(playbackRate)
  const qualityRef = useRef(quality)
  const onPlaybackRateChangeRef = useRef(onPlaybackRateChange)
  const onQualityChangeRef = useRef(onQualityChange)
  const onQualitiesChangeRef = useRef(onQualitiesChange)
  onTimeRef.current = onTime
  onPlayingChangeRef.current = onPlayingChange
  onEndedRef.current = onEnded
  startSecondsRef.current = startSeconds
  playbackRateRef.current = playbackRate
  qualityRef.current = quality
  onPlaybackRateChangeRef.current = onPlaybackRateChange
  onQualityChangeRef.current = onQualityChange
  onQualitiesChangeRef.current = onQualitiesChange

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

  // Settings changes apply immediately; the refs also survive video reloads.
  useEffect(() => {
    const player = playerRef.current
    if (!player) return
    try {
      if (player.setPlaybackRate && player.getPlaybackRate?.() !== playbackRate) {
        player.setPlaybackRate(playbackRate)
      }
    } catch {
      /* rate control unavailable */
    }
  }, [playbackRate])

  useEffect(() => {
    const player = playerRef.current
    if (!player) return
    try {
      // 'default' asks YouTube to manage quality again after an explicit pick.
      player.setPlaybackQuality?.(quality === 'auto' ? 'default' : quality)
    } catch {
      /* quality control unavailable */
    }
  }, [quality])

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

    function applyPreferences(player: YTPlayer): void {
      try {
        const rate = playbackRateRef.current
        if (
          Number.isFinite(rate) &&
          player.setPlaybackRate &&
          player.getPlaybackRate?.() !== rate
        ) {
          player.setPlaybackRate(rate)
        }
      } catch {
        /* playback-rate control is rejected in some embeds */
      }
      try {
        if (qualityRef.current !== 'auto' && player.setPlaybackQuality) {
          player.setPlaybackQuality(qualityRef.current)
        }
      } catch {
        /* quality is best effort; YouTube may ignore it */
      }
    }

    function publishQualities(player: YTPlayer): void {
      try {
        const levels = player.getAvailableQualityLevels?.() ?? []
        onQualitiesChangeRef.current?.(
          Array.isArray(levels) ? levels.filter((level) => typeof level === 'string') : [],
        )
      } catch {
        onQualitiesChangeRef.current?.([])
      }
    }

    void loadYouTubeApi()
      .then((yt) => {
        if (cancelled || !iframe.isConnected) return
        const player = new yt.Player(iframe, {
          host: 'https://www.youtube-nocookie.com',
          events: {
            onReady: () => {
              if (cancelled) return
              // Our DOM captions are the only captions on screen.
              try {
                player.unloadModule?.('captions')
                player.setOption?.('captions', 'track', {})
              } catch {
                /* captions module unavailable */
              }
              applyPreferences(player)
              publishQualities(player)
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
              // A newly loaded video resets speed/quality; reapply on play.
              if (playing) {
                applyPreferences(player)
                // Quality levels may only be known once the stream starts.
                publishQualities(player)
              }
              // Snap the clock on every transition so pauses never drift.
              try {
                const current = player.getCurrentTime()
                if (Number.isFinite(current)) onTimeRef.current?.(current)
              } catch {
                /* ignore */
              }
            },
            onPlaybackRateChange: (event) => {
              if (!cancelled && Number.isFinite(event.data)) {
                onPlaybackRateChangeRef.current?.(event.data)
              }
            },
            onPlaybackQualityChange: (event) => {
              if (!cancelled && typeof event.data === 'string') {
                onQualityChangeRef.current?.(event.data)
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
        className={[
          'player-frame relative block w-full overflow-hidden',
          fill ? 'h-full' : 'rounded-card border border-border',
        ].join(' ')}
        onClick={() => {
          setStarted(true)
          onTimeRef.current?.(Math.max(0, startSecondsRef.current))
        }}
        aria-label="Load the YouTube player"
      >
        {thumbFailed ? (
          <span
            className={[
              'flex w-full flex-col items-center justify-center gap-2 bg-surface-2 text-muted',
              fill ? 'h-full' : 'aspect-video',
            ].join(' ')}
          >
            <Play size={28} weight="fill" />
            <span className="text-sm font-semibold">YouTube thumbnail blocked</span>
          </span>
        ) : (
          <img
            src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`}
            alt=""
            className={['w-full object-cover', fill ? 'h-full' : 'aspect-video'].join(' ')}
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
    `?enablejsapi=1&rel=0&cc_load_policy=0&playsinline=1&fs=0&iv_load_policy=3${resumeParam}` +
    (origin ? `&origin=${encodeURIComponent(origin)}` : '')

  return (
    <div
      className={[
        'player-frame overflow-hidden',
        fill ? 'h-full w-full' : 'rounded-card border border-border',
      ].join(' ')}
    >
      <iframe
        ref={iframeRef}
        src={src}
        title="YouTube video"
        // fs=0 hides YouTube's fullscreen button; dropping allowFullScreen
        // also blocks its `f` shortcut, so the app owns the fullscreen layout
        // (the only way our subtitle overlay can stay visible).
        className={fill ? 'h-full w-full' : 'aspect-video w-full'}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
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
