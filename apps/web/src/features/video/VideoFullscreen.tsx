import { useEffect, useRef, useState, type ReactNode } from 'react'

export interface VideoFullscreenState {
  active: boolean
  supported: boolean
  toggle: () => void
}

interface VideoFullscreenProps {
  /**
   * The player stage and its controls. Receives the fullscreen state so the
   * page can hide the lines list, show an exit button, and keep the subtitle
   * overlay inside the fullscreened element.
   */
  children: (state: VideoFullscreenState) => ReactNode
  /** Accessible name used by the page's fullscreen button. */
  label?: string
}

/**
 * Theater fullscreen: expands the player *together with* its DOM subtitle
 * overlay, so tappable lines stay available while fullscreen. This is
 * deliberately not the YouTube/native fullscreen button — a cross-origin
 * iframe cannot host our overlay.
 *
 * When the browser exposes no Fullscreen API (notably iOS), the same layout is
 * fixed over the viewport as a fallback. No component sits inside a scrollable
 * fullscreen container anymore, which used to make entering fullscreen jump to
 * the end of the subtitle list.
 */
export function VideoFullscreen({ children, label }: VideoFullscreenProps) {
  const frameRef = useRef<HTMLDivElement | null>(null)
  const [nativeActive, setNativeActive] = useState(false)
  const [pseudo, setPseudo] = useState(false)
  const [supported, setSupported] = useState(false)
  const active = nativeActive || pseudo

  useEffect(() => {
    setSupported(true)
    function onChange(): void {
      const frame = frameRef.current
      const entered = frame !== null && document.fullscreenElement === frame
      setNativeActive(entered)
      if (entered) {
        // Never inherit the scroll offset that caused the page jump.
        frame.scrollTop = 0
        window.scrollTo(0, 0)
      }
    }
    document.addEventListener('fullscreenchange', onChange)
    document.addEventListener('webkitfullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      document.removeEventListener('webkitfullscreenchange', onChange)
    }
  }, [])

  // Pseudo-fullscreen (and native fullscreen on some browsers) must not let
  // the page scroll behind the player.
  useEffect(() => {
    if (!active) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [active])

  useEffect(() => {
    if (!pseudo) return
    function onKey(event: KeyboardEvent): void {
      if (event.key === 'Escape') setPseudo(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [pseudo])

  function toggle(): void {
    const frame = frameRef.current
    if (!frame) return
    if (document.fullscreenElement === frame) {
      void document.exitFullscreen?.().catch(() => setNativeActive(false))
      return
    }
    if (pseudo) {
      setPseudo(false)
      return
    }
    if (typeof frame.requestFullscreen === 'function') {
      void frame.requestFullscreen().catch(() => {
        // Permission denied (e.g. inside an iframe): keep the same layout by
        // fixing it over the viewport instead of falling back to inline.
        setPseudo(true)
      })
      return
    }
    setPseudo(true)
  }

  return (
    <div
      ref={frameRef}
      aria-label={label}
      className={[
        active ? 'video-fullscreen relative flex flex-col bg-black' : 'relative',
        pseudo ? 'video-pseudo-fullscreen fixed inset-0 z-[100] flex flex-col bg-black' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children({ active, supported, toggle })}
    </div>
  )
}
