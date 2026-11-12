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
 * The wrapper is a `<dialog>` rather than a `<div>` because iOS Safari has no
 * element-level Fullscreen API for anything but `<video>`. Opening the dialog
 * modally puts the player in the browser's top layer, so it escapes transformed
 * ancestors (the page entrance animation) and page chrome without reparenting
 * the iframe — a portal would reload the video.
 *
 * Browsers refuse `requestFullscreen()` on a `<dialog>` itself ("Dialog
 * elements are invalid"), so the request goes to the inner screen wrapper.
 * The dialog is only the top-layer fallback for platforms without element
 * fullscreen.
 */
export function VideoFullscreen({ children, label }: VideoFullscreenProps) {
  const frameRef = useRef<HTMLDialogElement | null>(null)
  const screenRef = useRef<HTMLDivElement | null>(null)
  const [nativeActive, setNativeActive] = useState(false)
  const [pseudo, setPseudo] = useState(false)
  const [supported, setSupported] = useState(false)
  const active = nativeActive || pseudo

  useEffect(() => {
    // The top-layer fallback always works, so the button stays enabled even on
    // platforms without the element Fullscreen API.
    setSupported(true)
    const screen = screenRef.current
    function onChange(): void {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null
      }
      const entered =
        screen !== null &&
        (document.fullscreenElement === screen || doc.webkitFullscreenElement === screen)
      setNativeActive(entered)
      if (entered) {
        // Never inherit the scroll offset that caused the page jump.
        if (frameRef.current) frameRef.current.scrollTop = 0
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

  // Outside fullscreen the dialog stays open (non-modal), which behaves like
  // the plain wrapper div it replaced. `showModal` then elevates the same DOM
  // node into the top layer without reparenting the iframe. jsdom does not
  // implement `showModal`, so the `open` attribute is the fallback there.
  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    if (!pseudo) {
      if (frame.open) {
        if (typeof frame.close === 'function') frame.close()
        else frame.removeAttribute('open')
      }
      frame.setAttribute('open', '')
      return
    }
    if (frame.open) frame.removeAttribute('open')
    if (typeof frame.showModal === 'function') {
      try {
        frame.showModal()
        return
      } catch {
        /* fall through to the attribute */
      }
    }
    frame.setAttribute('open', '')
  }, [pseudo])

  useEffect(() => {
    if (!pseudo) return
    function onKey(event: KeyboardEvent): void {
      if (event.key === 'Escape') setPseudo(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [pseudo])

  function toggle(): void {
    const screen = screenRef.current as
      | (HTMLDivElement & {
          webkitRequestFullscreen?: () => Promise<void> | void
        })
      | null
    if (!screen) return
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null
      webkitExitFullscreen?: () => Promise<void> | void
    }
    if (document.fullscreenElement === screen || doc.webkitFullscreenElement === screen) {
      const exit = document.exitFullscreen?.bind(document) ?? doc.webkitExitFullscreen?.bind(doc)
      void Promise.resolve(exit?.()).catch(() => setNativeActive(false))
      return
    }
    if (pseudo) {
      setPseudo(false)
      return
    }
    if (typeof screen.requestFullscreen === 'function') {
      void screen.requestFullscreen().catch(() => {
        // Permission denied (e.g. inside an iframe, or iOS) keeps the same
        // layout by opening the dialog over the viewport instead.
        setPseudo(true)
      })
      return
    }
    if (typeof screen.webkitRequestFullscreen === 'function') {
      void Promise.resolve(screen.webkitRequestFullscreen()).catch(() => setPseudo(true))
      return
    }
    setPseudo(true)
  }

  return (
    <dialog
      ref={frameRef}
      aria-label={active ? label : undefined}
      role={active ? 'dialog' : 'presentation'}
      onClose={() => setPseudo(false)}
      className={[
        'video-frame m-0 w-full max-w-none border-0 bg-transparent p-0',
        // Outside the fallback the dialog needs `relative` to stay in the page
        // flow (the browser otherwise positions it absolutely). Inside the
        // fallback that same utility would beat `fixed`, so drop it there.
        pseudo
          ? 'video-pseudo-fullscreen fixed inset-0 z-[200] flex flex-col bg-black'
          : 'relative',
      ].join(' ')}
    >
      <div
        ref={screenRef}
        className={['video-screen', active ? 'video-fullscreen flex flex-col bg-black' : ''].join(
          ' ',
        )}
      >
        {children({ active, supported, toggle })}
      </div>
    </dialog>
  )
}
