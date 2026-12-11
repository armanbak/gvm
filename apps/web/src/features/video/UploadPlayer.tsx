import { useCallback, useEffect, useRef, useState } from 'react'
import { Play } from '@phosphor-icons/react'

interface UploadPlayerProps {
  src: string
  onTime: (time: number) => void
  /** Bump `nonce` to seek; the player jumps to `time`. */
  seekSignal: { time: number; nonce: number } | null
  /** While true the video stays paused (e.g. a Persian bubble is open). */
  paused?: boolean
  /** Playback speed from the Watch controls. */
  playbackRate?: number
  /** Fill the fullscreen stage instead of keeping the 16:9 inline shape. */
  fill?: boolean
  /** Play/pause changes, so Watch can save progress and warm upcoming words. */
  onPlayingChange?: (playing: boolean) => void
  /** Total duration in seconds once metadata is known. */
  onDurationChange?: (duration: number) => void
  /**
   * Resume point for a remembered file, applied once when this source's
   * metadata lands. Ignored at 1s or below (a fresh start, not a jump).
   */
  startSeconds?: number
  /** Bump `nonce` to play or pause; the app's control strip owns transport. */
  toggleSignal?: { nonce: number } | null
  /** Fired when playback reaches the end. */
  onEnded?: () => void
  /**
   * Fired once per source when the element cannot load/decode the file
   * (e.g. an unsupported codec); receives the MediaError code.
   */
  onError?: (code: number) => void
  /** Start playing as soon as metadata lands (best effort; autoplay rules may refuse). */
  autoPlay?: boolean
  /**
   * Registers the direct play/pause toggle so the control strip can call it
   * synchronously inside its click handler — some engines (Safari/iOS) only
   * honor `play()` during the gesture itself, not in a later effect.
   */
  onToggleReady?: (toggle: (() => void) | null) => void
  /** Desired volume 0..1, applied to the element whenever it changes. */
  volume?: number
  /** Desired mute state, applied to the element whenever it changes. */
  muted?: boolean
}

/** play() returns a promise in browsers; never let its rejection escape. */
function playSafely(video: HTMLVideoElement): void {
  try {
    const started = video.play() as Promise<void> | undefined
    started?.catch(() => {
      /* autoplay guard or an unreadable file: the reader resumes by hand */
    })
  } catch {
    /* play() itself unavailable */
  }
}

/** Short in-player explanation when the browser cannot decode the file. */
function errorMessage(code: number): string {
  return code === 3 || code === 4
    ? "Can't play this file in this browser (unsupported codec or container)."
    : "This file couldn't be played."
}

/**
 * A local file rendered exactly like the YouTube player: no native controls,
 * transport lives in `WatchPlayerBar`, and time flows to the subtitles.
 */
export function UploadPlayer({
  src,
  onTime,
  seekSignal,
  paused = false,
  playbackRate = 1,
  fill = false,
  onPlayingChange,
  onDurationChange,
  startSeconds = 0,
  toggleSignal,
  onEnded,
  onError,
  autoPlay = false,
  onToggleReady,
  volume = 1,
  muted = false,
}: UploadPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  // Remembers whether playback was running when the pause arrived, so closing
  // the bubble resumes only what was actually playing.
  const autoResumeRef = useRef(false)
  const onTimeRef = useRef(onTime)
  onTimeRef.current = onTime
  // The resume jump happens once per source; later metadata events for the
  // same blob URL must not yank a reader who already sought elsewhere.
  const resumeAppliedRef = useRef<string | null>(null)
  const autoPlayAppliedRef = useRef<string | null>(null)
  const errorReportedRef = useRef<string | null>(null)
  const onEndedRef = useRef(onEnded)
  const onErrorRef = useRef(onError)
  onEndedRef.current = onEnded
  onErrorRef.current = onError
  const [playing, setPlaying] = useState(false)
  const [errorCode, setErrorCode] = useState<number | null>(null)

  // A new source starts clean: no stale error chip or play state.
  useEffect(() => {
    setErrorCode(null)
    setPlaying(false)
  }, [src])

  /** Play/pause against the element's own state — the strip and picture taps share it. */
  const toggleVideo = useCallback((): void => {
    const video = videoRef.current
    if (!video) return
    if (video.paused || video.ended) {
      playSafely(video)
    } else {
      try {
        video.pause()
      } catch {
        /* tearing down */
      }
    }
  }, [])

  // Let the control strip toggle synchronously in its click handler.
  useEffect(() => {
    onToggleReady?.(toggleVideo)
    return () => onToggleReady?.(null)
  }, [toggleVideo, onToggleReady])

  // Fallback transport path (kept for symmetry with the embed): bump a nonce.
  useEffect(() => {
    if (!toggleSignal) return
    toggleVideo()
  }, [toggleSignal, toggleVideo])

  useEffect(() => {
    if (seekSignal && videoRef.current) {
      try {
        videoRef.current.currentTime = seekSignal.time
      } catch {
        /* not ready yet */
      }
    }
  }, [seekSignal])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !Number.isFinite(playbackRate)) return
    try {
      video.playbackRate = playbackRate
    } catch {
      /* some browsers reject unusual rates before metadata is ready */
    }
  }, [playbackRate])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    try {
      video.volume = Math.min(1, Math.max(0, volume))
      video.muted = muted
    } catch {
      /* volume is best effort before metadata */
    }
  }, [volume, muted])

  // `timeupdate` fires only a few times a second and unevenly, which makes
  // the subtitle line lag the voice by up to a quarter second. While the
  // file plays, sample the element's own clock at ~10Hz via rAF so the
  // highlighted cue tracks the audio closely.
  useEffect(() => {
    const video = videoRef.current
    if (!video || typeof requestAnimationFrame !== 'function') return
    let frame = 0
    let last = 0
    let sampling = false
    const loop = (stamp: number) => {
      if (!sampling) return
      if (stamp - last >= 100) {
        last = stamp
        onTimeRef.current(video.currentTime)
      }
      frame = requestAnimationFrame(loop)
    }
    const start = () => {
      if (sampling) return
      sampling = true
      last = 0
      frame = requestAnimationFrame(loop)
    }
    const stop = () => {
      sampling = false
      cancelAnimationFrame(frame)
    }
    video.addEventListener('play', start)
    video.addEventListener('pause', stop)
    video.addEventListener('ended', stop)
    if (!video.paused && !video.ended) start()
    return () => {
      stop()
      video.removeEventListener('play', start)
      video.removeEventListener('pause', stop)
      video.removeEventListener('ended', stop)
    }
  }, [src])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (paused) {
      autoResumeRef.current = !video.paused && !video.ended
      try {
        video.pause()
      } catch {
        /* not ready yet */
      }
    } else if (autoResumeRef.current) {
      autoResumeRef.current = false
      playSafely(video)
    }
  }, [paused])

  return (
    <div
      className={[
        'player-frame relative overflow-hidden bg-black',
        fill ? 'h-full w-full' : '',
      ].join(' ')}
    >
      <video
        ref={videoRef}
        src={src}
        playsInline
        preload="metadata"
        className={fill ? 'h-full w-full' : 'aspect-video w-full'}
        onClick={toggleVideo}
        onError={(event) => {
          const code = event.currentTarget.error?.code ?? 0
          setErrorCode(code)
          const key = `${src}:${code}`
          if (errorReportedRef.current === key) return
          errorReportedRef.current = key
          onErrorRef.current?.(code)
        }}
        onTimeUpdate={(event) => onTime(event.currentTarget.currentTime)}
        onSeeked={(event) => onTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => {
          const video = event.currentTarget
          onDurationChange?.(video.duration)
          const resumeKey = `${src}@${startSeconds}`
          if (startSeconds > 1 && resumeAppliedRef.current !== resumeKey) {
            resumeAppliedRef.current = resumeKey
            try {
              video.currentTime = startSeconds
            } catch {
              /* metadata is ready, but some engines still reject the jump */
            }
          }
          onTime(video.currentTime)
          if (autoPlay && autoPlayAppliedRef.current !== src) {
            autoPlayAppliedRef.current = src
            playSafely(video)
          }
        }}
        onPlay={() => {
          setPlaying(true)
          onPlayingChange?.(true)
        }}
        onPause={() => {
          setPlaying(false)
          onPlayingChange?.(false)
        }}
        onEnded={() => {
          setPlaying(false)
          onPlayingChange?.(false)
          onEndedRef.current?.()
        }}
      />
      {!playing && !paused && errorCode === null && (
        <button
          type="button"
          aria-label="Play"
          onClick={toggleVideo}
          className="absolute inset-0 z-[5] flex items-center justify-center"
        >
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-on-accent shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] ring-1 ring-white/40">
            <Play size={26} weight="fill" />
          </span>
        </button>
      )}
      {errorCode !== null && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-[6] flex justify-center px-3">
          <p className="rounded-lg bg-black/75 px-3 py-1.5 text-center text-sm text-white">
            {errorMessage(errorCode)}
          </p>
        </div>
      )}
    </div>
  )
}
