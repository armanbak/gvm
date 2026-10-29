import { useEffect, useRef } from 'react'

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
}

/** A plain video element for uploaded files; time flows to the subtitles. */
export function UploadPlayer({
  src,
  onTime,
  seekSignal,
  paused = false,
  playbackRate = 1,
  fill = false,
  onPlayingChange,
}: UploadPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  // Remembers whether playback was running when the pause arrived, so closing
  // the bubble resumes only what was actually playing.
  const autoResumeRef = useRef(false)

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
    if (paused) {
      autoResumeRef.current = !video.paused && !video.ended
      try {
        video.pause()
      } catch {
        /* not ready yet */
      }
    } else if (autoResumeRef.current) {
      autoResumeRef.current = false
      void video.play().catch(() => {
        /* autoplay guard: the reader resumes by hand */
      })
    }
  }, [paused])

  return (
    <div
      className={['player-frame overflow-hidden bg-black', fill ? 'h-full w-full' : ''].join(' ')}
    >
      <video
        ref={videoRef}
        src={src}
        controls
        playsInline
        preload="metadata"
        className={fill ? 'h-full w-full' : 'aspect-video w-full'}
        onTimeUpdate={(event) => onTime(event.currentTarget.currentTime)}
        onSeeked={(event) => onTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => onTime(event.currentTarget.currentTime)}
        onPlay={() => onPlayingChange?.(true)}
        onPause={() => onPlayingChange?.(false)}
        onEnded={() => onPlayingChange?.(false)}
      />
    </div>
  )
}
