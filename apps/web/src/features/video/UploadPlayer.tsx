import { useEffect, useRef } from 'react'

interface UploadPlayerProps {
  src: string
  onTime: (time: number) => void
  /** Bump `nonce` to seek; the player jumps to `time`. */
  seekSignal: { time: number; nonce: number } | null
}

/** A plain video element for uploaded files; time flows to the subtitles. */
export function UploadPlayer({ src, onTime, seekSignal }: UploadPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    if (seekSignal && videoRef.current) {
      try {
        videoRef.current.currentTime = seekSignal.time
      } catch {
        /* not ready yet */
      }
    }
  }, [seekSignal])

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
