import { useEffect, useRef, useState } from 'react'
import { Play } from '@phosphor-icons/react'

interface YouTubePlayerProps {
  videoId: string
  /** Bump `nonce` to seek; the player seeks without reloading. */
  seekSignal: { time: number; nonce: number } | null
  /** Real playback position in seconds, polled from the player (~10Hz). */
  onTime?: (time: number) => void
  /** Total duration in seconds once the player knows it. */
  onDurationChange?: (duration: number) => void
  /** True while the video is actually playing (pauses stop subtitle drift). */
  onPlayingChange?: (playing: boolean) => void
  /** Bump `nonce` to play or pause without exposing the player instance. */
  toggleSignal?: { nonce: number } | null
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
  /** Desired volume 0..1; applied on ready and whenever it changes. */
  volume?: number
  /** Desired mute state; applied on ready and whenever it changes. */
  muted?: boolean
}

interface YTPlayer {
  getCurrentTime: () => number
  getDuration?: () => number
  seekTo: (seconds: number, allowSeekAhead: boolean) => void
  loadVideoById: (videoId: string, startSeconds?: number) => void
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
  setVolume?: (volume: number) => void
  getVolume?: () => number
  mute?: () => void
  unMute?: () => void
  isMuted?: () => boolean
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
  onDurationChange,
  onPlayingChange,
  toggleSignal,
  paused = false,
  startSeconds = 0,
  onEnded,
  fill = false,
  playbackRate = 1,
  onPlaybackRateChange,
  quality = 'auto',
  onQualityChange,
  onQualitiesChange,
  volume = 1,
  muted = false,
}: YouTubePlayerProps) {
  // The frame is created once, for the video that was showing when the reader
  // tapped play. Later videos use loadVideoById, so React must never touch the
  // iframe src again: a reload would race the API and blank the player.
  const [frame, setFrame] = useState<{ videoId: string; startSeconds: number } | null>(null)
  const started = frame !== null
  const [thumbFailed, setThumbFailed] = useState(false)
  const [failed, setFailed] = useState(false)
  // If the API script is blocked, controls=0 would leave a video with no way
  // to play it. Reload that rare fallback with YouTube's native controls.
  const [apiFailed, setApiFailed] = useState(false)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const playerRef = useRef<YTPlayer | null>(null)
  // Remembers whether playback was running when the pause arrived, so closing
  // the bubble resumes only what was actually playing.
  const playingRef = useRef(false)
  const autoResumeRef = useRef(false)
  const pausedRef = useRef(paused)
  const onTimeRef = useRef(onTime)
  const onDurationChangeRef = useRef(onDurationChange)
  const onPlayingChangeRef = useRef(onPlayingChange)
  const onEndedRef = useRef(onEnded)
  const videoIdRef = useRef(videoId)
  const startSecondsRef = useRef(startSeconds)
  const playbackRateRef = useRef(playbackRate)
  const qualityRef = useRef(quality)
  const onPlaybackRateChangeRef = useRef(onPlaybackRateChange)
  const onQualityChangeRef = useRef(onQualityChange)
  const onQualitiesChangeRef = useRef(onQualitiesChange)
  const volumeRef = useRef(volume)
  const mutedRef = useRef(muted)
  pausedRef.current = paused
  onTimeRef.current = onTime
  onDurationChangeRef.current = onDurationChange
  onPlayingChangeRef.current = onPlayingChange
  onEndedRef.current = onEnded
  videoIdRef.current = videoId
  startSecondsRef.current = startSeconds
  playbackRateRef.current = playbackRate
  qualityRef.current = quality
  onPlaybackRateChangeRef.current = onPlaybackRateChange
  onQualityChangeRef.current = onQualityChange
  onQualitiesChangeRef.current = onQualitiesChange
  volumeRef.current = volume
  mutedRef.current = muted

  useEffect(() => {
    // Once the frame exists, a new video keeps using it (related/autoplay).
    // An unstarted facade stays a facade until the reader taps play.
    setThumbFailed(false)
    setFailed(false)
  }, [videoId])

  // A new video in an existing player: load it without remounting.
  useEffect(() => {
    if (!started || !playerRef.current) return
    try {
      const resume = Math.max(0, startSecondsRef.current)
      if (resume > 1) playerRef.current.loadVideoById(videoId, resume)
      else playerRef.current.loadVideoById(videoId)
    } catch {
      /* player not ready yet; onReady loads the current id once it is */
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

  // Keyboard volume/mute arrives live; applyPreferences reapplies on ready.
  useEffect(() => {
    const player = playerRef.current
    if (!player) return
    try {
      const level = Math.round(Math.min(1, Math.max(0, volume)) * 100)
      if (player.setVolume && player.getVolume?.() !== level) player.setVolume(level)
      if (muted) player.mute?.()
      else if (player.isMuted?.()) player.unMute?.()
    } catch {
      /* volume control unavailable */
    }
  }, [volume, muted])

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

  // The control strip below the video cannot reach the cross-origin player;
  // it sends a nonce and the player toggles whichever state it is really in.
  useEffect(() => {
    if (!toggleSignal) return
    const player = playerRef.current
    if (!player) return
    try {
      if (playingRef.current) player.pauseVideo?.()
      else player.playVideo?.()
    } catch {
      /* player not ready or tearing down */
    }
  }, [toggleSignal])

  // The player belongs to the frame, not to one video: videoId changes travel
  // through loadVideoById above. Depending on videoId here used to tear the
  // player down and call destroy(), which removes the iframe from the DOM.
  useEffect(() => {
    if (!started || apiFailed || !iframeRef.current) return
    let cancelled = false
    let pollId = 0
    const iframe = iframeRef.current

    function publishDuration(player: YTPlayer): void {
      try {
        const duration = player.getDuration?.()
        if (Number.isFinite(duration)) onDurationChangeRef.current?.(duration as number)
      } catch {
        /* duration is only known once metadata has loaded */
      }
    }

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
        publishDuration(player)
        // ~10Hz keeps the subtitle line within a frame or two of the voice;
        // the IFrame clock read is cheap compared to a visibly late cue.
      }, 100)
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
      try {
        const level = Math.round(Math.min(1, Math.max(0, volumeRef.current)) * 100)
        if (player.setVolume && player.getVolume?.() !== level) player.setVolume(level)
        if (mutedRef.current) player.mute?.()
        else if (player.isMuted?.()) player.unMute?.()
      } catch {
        /* volume control is rejected in some embeds */
      }
    }

    function hideNativeCaptions(player: YTPlayer): void {
      try {
        // The app paints the German cue itself; YouTube's own captions would
        // double up underneath it (and cc_load_policy=0 is only a default).
        player.unloadModule?.('captions')
        player.setOption?.('captions', 'track', {})
      } catch {
        /* captions module unavailable */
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
              hideNativeCaptions(player)
              applyPreferences(player)
              publishQualities(player)
              publishDuration(player)
              const resume = Math.max(0, startSecondsRef.current)
              // The reader can switch videos while the API script is still
              // loading; the frame still holds the first id, so catch up here.
              const target = videoIdRef.current
              if (frame && target !== frame.videoId) {
                try {
                  if (resume > 1) player.loadVideoById(target, resume)
                  else player.loadVideoById(target)
                  if (resume > 1) onTimeRef.current?.(resume)
                } catch {
                  /* the next state change can retry through the regular path */
                }
              } else if (resume > 1) {
                try {
                  player.seekTo(resume, true)
                  onTimeRef.current?.(resume)
                } catch {
                  /* the first poll will report the real position */
                }
              }
              // The facade tap was the reader's play gesture; now that the API
              // is ready, start playback without a second click. If autoplay
              // is blocked, the app's control strip can still start it.
              if (!pausedRef.current) {
                try {
                  player.playVideo?.()
                } catch {
                  /* autoplay guard */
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
                hideNativeCaptions(player)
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
              publishDuration(player)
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
        // API script blocked (offline/filtered network): fall back to the
        // native controls so the video is still playable; subtitles just won't
        // auto-follow until the API can load.
        if (!cancelled) {
          setFailed(false)
          setApiFailed(true)
        }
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
  }, [started, apiFailed, frame])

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
          fill ? 'h-full' : '',
        ].join(' ')}
        onClick={() => {
          const resume = Math.max(0, startSecondsRef.current)
          setFrame({ videoId, startSeconds: resume })
          onTimeRef.current?.(resume)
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
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-on-accent shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] ring-1 ring-white/40 backdrop-blur-sm">
            <Play size={26} weight="fill" />
          </span>
        </span>
      </button>
    )
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  // Only the native-controls fallback may change the src: every other video
  // change goes through the API, which keeps this iframe (and the video) alive.
  const srcVideo = apiFailed ? { videoId, startSeconds: 0 } : (frame ?? { videoId, startSeconds })
  const resumeParam = srcVideo.startSeconds > 1 ? `&start=${Math.floor(srcVideo.startSeconds)}` : ''
  const src =
    `https://www.youtube-nocookie.com/embed/${srcVideo.videoId}` +
    // controls=0 is the only way to remove YouTube's volume, settings and
    // captions buttons. The app owns play/seek in the control strip instead.
    // `controls=1` only appears if the API script itself cannot load.
    `?enablejsapi=1&rel=0&cc_load_policy=0&playsinline=1&controls=${apiFailed ? 1 : 0}&fs=0&iv_load_policy=3${resumeParam}` +
    (origin ? `&origin=${encodeURIComponent(origin)}` : '')

  return (
    <div className={['player-frame overflow-hidden', fill ? 'h-full w-full' : ''].join(' ')}>
      <iframe
        key={apiFailed ? 'native-controls' : 'clean-controls'}
        ref={iframeRef}
        src={src}
        title="YouTube video"
        // controls=0 removes the native control strip; fs=0 and dropping
        // allowFullScreen block YouTube fullscreen too, so the app owns the
        // layout and its subtitle overlay stays visible.
        className={fill ? 'h-full w-full' : 'aspect-video w-full'}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
      />
      {failed && (
        <p role="alert" className="bg-surface-2 px-3 py-2 text-sm text-muted">
          YouTube reported this video cannot be embedded here — it may be restricted. Subtitles stay
          readable below.
        </p>
      )}
    </div>
  )
}
