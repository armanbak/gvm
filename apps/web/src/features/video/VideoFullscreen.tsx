import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowsIn, ArrowsOut } from '@phosphor-icons/react'

interface VideoFullscreenProps {
  children: ReactNode
  /** Accessible name for the toggle, e.g. the video title. */
  label: string
}

/**
 * Theater fullscreen: expands the player *together with* its subtitles, so
 * tappable lines stay available while fullscreen. This is deliberately not
 * the YouTube/native fullscreen button — a cross-origin iframe (or a
 * fullscreened bare `<video>`) cannot host our DOM overlay, so the native
 * button always shows video only.
 */
export function VideoFullscreen({ children, label }: VideoFullscreenProps) {
  const frameRef = useRef<HTMLDivElement | null>(null)
  const [active, setActive] = useState(false)
  const [supported, setSupported] = useState(false)

  useEffect(() => {
    setSupported(
      typeof document !== 'undefined' &&
        typeof frameRef.current?.requestFullscreen === 'function',
    )
    function onChange(): void {
      setActive(document.fullscreenElement === frameRef.current)
    }
    document.addEventListener('fullscreenchange', onChange)
    document.addEventListener('webkitfullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      document.removeEventListener('webkitfullscreenchange', onChange)
    }
  }, [])

  async function toggle(): Promise<void> {
    const frame = frameRef.current
    if (!frame) return
    try {
      if (document.fullscreenElement === frame) {
        await document.exitFullscreen()
      } else {
        await frame.requestFullscreen()
      }
    } catch {
      // Fullscreen denied (e.g. inside an iframe without permission):
      // the inline player keeps working, subtitles stay below it.
      setActive(false)
    }
  }

  return (
    <div
      ref={frameRef}
      className={active ? 'relative overflow-y-auto bg-surface p-3' : 'relative'}
    >
      {children}
      {supported && (
        <button
          type="button"
          className="btn btn-ghost absolute top-2 right-2 min-h-9 gap-1 bg-black/60 px-2 text-sm text-white hover:bg-black/80"
          aria-pressed={active}
          aria-label={active ? `Exit fullscreen for ${label}` : `Show ${label} fullscreen with subtitles`}
          onClick={() => void toggle()}
        >
          {active ? <ArrowsIn size={16} weight="bold" /> : <ArrowsOut size={16} weight="bold" />}
          {active ? 'Exit' : 'Full'}
        </button>
      )}
    </div>
  )
}
