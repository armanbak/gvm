import { useEffect, useRef, useState } from 'react'
import { Play } from '@phosphor-icons/react'

interface YouTubePlayerProps {
  videoId: string
  onTime: (time: number) => void
  /** Bump `nonce` to seek; the player jumps to `time`. */
  seekSignal: { time: number; nonce: number } | null
  /** YouTube itself refused playback (blocked, embed-disabled, gone). */
  onError?: () => void
}

interface YtPlayer {
  getCurrentTime: () => number
  seekTo: (time: number, allowSeekAhead: boolean) => void
  destroy: () => void
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        elementId: string,
        options: {
          videoId: string
          playerVars?: Record<string, number | string>
          events?: { onReady?: () => void; onError?: () => void }
        },
      ) => YtPlayer
    }
    onYouTubeIframeAPIReady?: () => void
  }
}

let apiPromise: Promise<void> | null = null

/** Loads the IFrame API once; resolves when `window.YT` is ready. */
function loadIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'))
  if (window.YT?.Player) return Promise.resolve()
  if (apiPromise) return apiPromise
  apiPromise = new Promise<void>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previous?.()
      resolve()
    }
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.async = true
    script.onerror = () => {
      apiPromise = null
      reject(new Error('The YouTube player could not be loaded.'))
    }
    document.head.appendChild(script)
  })
  return apiPromise
}

/**
 * Privacy-first YouTube player: a thumbnail facade until tapped (no
 * third-party code before consent), then the nocookie embed with YouTube's
 * own captions off — the app renders its own tappable subtitles instead.
 */
export function YouTubePlayer({ videoId, onTime, seekSignal, onError }: YouTubePlayerProps) {
  const [started, setStarted] = useState(false)
  const [failed, setFailed] = useState(false)
  const [thumbFailed, setThumbFailed] = useState(false)
  const playerRef = useRef<YtPlayer | null>(null)
  const holderId = `yt-player-${videoId}`
  const onTimeRef = useRef(onTime)
  onTimeRef.current = onTime
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError

  useEffect(() => {
    setStarted(false)
    setFailed(false)
    setThumbFailed(false)
    playerRef.current = null
  }, [videoId])

  useEffect(() => {
    if (!started || failed) return
    let cancelled = false
    let timer: number | undefined
    let readyTimer: number | undefined
    let ready = false
    let player: YtPlayer | null = null
    const fail = () => {
      if (!cancelled) onErrorRef.current?.()
    }
    void loadIframeApi()
      .then(() => {
        if (cancelled || !window.YT) return
        player = new window.YT.Player(holderId, {
          videoId,
          playerVars: {
            cc_load_policy: 0,
            rel: 0,
            playsinline: 1,
            host: 'https://www.youtube-nocookie.com',
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              ready = true
              if (readyTimer !== undefined) window.clearTimeout(readyTimer)
            },
            onError: () => {
              ready = true
              fail()
            },
          },
        })
        playerRef.current = player
        // Every poll postMessages into the frame: a blocked frame answers
        // with console errors instead of time, so repeated failures mean a
        // dead player — fail fast instead of spamming for the full timeout.
        let failures = 0
        timer = window.setInterval(() => {
          try {
            onTimeRef.current(player!.getCurrentTime())
            failures = 0
          } catch {
            failures += 1
            if (failures >= 4) {
              if (timer !== undefined) window.clearInterval(timer)
              timer = undefined
              try {
                player?.destroy()
              } catch {
                /* already gone */
              }
              playerRef.current = null
              fail()
            }
          }
        }, 250)
        // A blocked iframe never becomes ready and its postMessage calls die
        // outside our code: give up loudly instead of hanging on a dead frame.
        readyTimer = window.setTimeout(() => {
          if (!ready) fail()
        }, 12000)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      if (timer !== undefined) window.clearInterval(timer)
      if (readyTimer !== undefined) window.clearTimeout(readyTimer)
      try {
        player?.destroy()
      } catch {
        /* already gone */
      }
      playerRef.current = null
    }
  }, [started, failed, videoId, holderId])

  useEffect(() => {
    if (seekSignal && playerRef.current) {
      try {
        playerRef.current.seekTo(seekSignal.time, true)
      } catch {
        /* player not ready yet */
      }
    }
  }, [seekSignal])

  if (failed) {
    return (
      <div className="card flex flex-col items-center gap-2 py-10 text-center">
        <p className="text-md font-semibold">The YouTube player could not be loaded.</p>
        <p className="text-sm text-muted">Check your connection and try again.</p>
      </div>
    )
  }

  if (!started) {
    return (
      <button
        type="button"
        className="relative block w-full overflow-hidden rounded-card border border-border"
        onClick={() => setStarted(true)}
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

  return (
    <div className="overflow-hidden rounded-card border border-border">
      <div id={holderId} className="aspect-video w-full" />
    </div>
  )
}
