import { useEffect, useState } from 'react'
import { Play } from '@phosphor-icons/react'

interface YouTubePlayerProps {
  videoId: string
  /** Bump `nonce` to seek; the frame reloads at `time`. */
  seekSignal: { time: number; nonce: number } | null
  /** The facade was tapped: playback restarts from zero. */
  onStart?: () => void
}

/**
 * A plain YouTube embed — deliberately no IFrame API. The API script plus
 * time polling postMessages into the frame, which turns any blocked frame
 * into endless console errors. A bare iframe either plays or shows the
 * network's own block page, quietly either way.
 */
export function YouTubePlayer({ videoId, seekSignal, onStart }: YouTubePlayerProps) {
  const [started, setStarted] = useState(false)
  const [thumbFailed, setThumbFailed] = useState(false)
  const [startAt, setStartAt] = useState(0)

  useEffect(() => {
    setStarted(false)
    setThumbFailed(false)
    setStartAt(0)
  }, [videoId])

  useEffect(() => {
    if (seekSignal) setStartAt(Math.max(0, Math.floor(seekSignal.time)))
  }, [seekSignal])

  if (!started) {
    return (
      <button
        type="button"
        className="relative block w-full overflow-hidden rounded-card border border-border"
        onClick={() => {
          setStarted(true)
          onStart?.()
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

  const src =
    `https://www.youtube-nocookie.com/embed/${videoId}` +
    `?rel=0&cc_load_policy=0&playsinline=1${startAt > 0 ? `&start=${startAt}` : ''}`

  return (
    <div className="overflow-hidden rounded-card border border-border">
      <iframe
        key={`${videoId}-${startAt}`}
        src={src}
        title="YouTube video"
        className="aspect-video w-full"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
      />
    </div>
  )
}
