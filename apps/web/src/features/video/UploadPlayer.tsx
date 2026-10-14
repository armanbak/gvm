import { useEffect, useRef } from 'react'

interface UploadPlayerProps {
  src: string
  onTime: (time: number) => void
  /** Bump `nonce` to seek; the player jumps to `time`. */
  seekSignal: { time: number; nonce: number } | null
  /** While true the video stays paused (e.g. a Persian bubble is open). */
  paused?: boolean
}

/** A plain video element for uploaded files; time flows to the subtitles. */
export function UploadPlayer({ src, onTime, seekSignal, paused = false }: UploadPlayerProps) {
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
    <div className="overflow-hidden rounded-card border border-border bg-black">
      <video
        ref={videoRef}
        src={src}
        controls
        playsInline
        preload="metadata"
        className="aspect-video w-full"
        onTimeUpdate={(event) => onTime(event.currentTarget.currentTime)}
        onSeeked={(event) => onTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => onTime(event.currentTarget.currentTime)}
      />
    </div>
  )
}
