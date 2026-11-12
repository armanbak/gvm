import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Plus, Sparkle, SquaresFour } from '@phosphor-icons/react'
import { useAppSelector } from '../../app/hooks'

const STORAGE_KEY = 'wortschatz.fab.v2'
/** Finger travel below this is a tap; above it is a drag. */
const TAP_SLOP_PX = 10
const EDGE_PX = 16
const FAB_PX = 56

interface FabSpot {
  side: 'left' | 'right'
  /**
   * Distance from the bottom of the viewport to the bottom of the button.
   * Bottom-anchored so the action list always grows upward and opening the
   * menu can never push the + button down.
   */
  bottom: number
}

function loadSpot(): FabSpot | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<FabSpot>
    if ((parsed.side === 'left' || parsed.side === 'right') && typeof parsed.bottom === 'number') {
      return { side: parsed.side, bottom: parsed.bottom }
    }
    return null
  } catch {
    return null
  }
}

function clampBottom(bottom: number): number {
  const max = Math.max(EDGE_PX, window.innerHeight - EDGE_PX - FAB_PX)
  return Math.min(Math.max(bottom, EDGE_PX), max)
}

interface LibraryFabProps {
  /** Select mode needs at least one word; otherwise only Add with AI shows. */
  hasWords: boolean
  onAddAi: () => void
  onSelect: () => void
}

/**
 * The library's only add entry point: a + button that expands into
 * Add-with-AI and Select actions. Pinned bottom-right by default; when the
 * "lock action button" setting is off it drags anywhere and snaps to the
 * nearest edge, AssistiveTouch-style, remembering its spot per device.
 */
export function LibraryFab({ hasWords, onAddAi, onSelect }: LibraryFabProps) {
  const locked = useAppSelector((state) => state.settings.fabLocked)
  const reduceMotion = useReducedMotion() ?? false
  const [open, setOpen] = useState(false)
  // Read the saved spot during the first render. Starting at null and filling
  // it in an effect made the button visibly jump on every remount.
  const [spot, setSpot] = useState<FabSpot | null>(() => loadSpot())
  const containerRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ startX: number; startY: number; startBottom: number } | null>(null)
  // A pointer tap already toggles in onPointerUp; this flag stops the
  // synthetic click that follows from toggling a second time. Keyboard
  // activation fires click with no pointer events, so it still works.
  const tapHandledRef = useRef(false)
  const [dragging, setDragging] = useState(false)

  // A smaller window cannot strand the button off-screen, so clamp on resize.
  useEffect(() => {
    const onResize = () =>
      setSpot((prev) => (prev ? { ...prev, bottom: clampBottom(prev.bottom) } : prev))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    // No dimming scrim: a tap anywhere outside the menu dismisses it, and the
    // tap still reaches whatever is behind — plain popover behaviour.
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open])

  function persist(next: FabSpot): void {
    setSpot(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      /* private mode: the spot simply does not survive a refresh */
    }
  }

  /** Live drag position: state only, no storage — writing on every move janks. */
  function moveSpot(next: FabSpot): void {
    setSpot(next)
  }

  function onPointerDown(event: React.PointerEvent): void {
    if (locked || open) return
    // Measure the live position so a first drag from the default corner does
    // not jump; afterwards the stored spot is the source of truth.
    const rect = event.currentTarget.getBoundingClientRect()
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      startBottom: spot ? spot.bottom : window.innerHeight - rect.bottom,
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      /* jsdom and older engines: dragging still works without capture */
    }
  }

  function onPointerMove(event: React.PointerEvent): void {
    const drag = dragRef.current
    if (!drag || locked) return
    const moved = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY)
    if (moved <= TAP_SLOP_PX) return
    setDragging(true)
    setOpen(false)
    moveSpot({
      side: spot?.side ?? 'right',
      bottom: clampBottom(drag.startBottom - (event.clientY - drag.startY)),
    })
  }

  function endDrag(event: React.PointerEvent, cancelled: boolean): void {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag || locked) return
    const moved = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY)
    if (!cancelled && moved <= TAP_SLOP_PX) {
      tapHandledRef.current = true
      setOpen((value) => !value)
      setDragging(false)
      return
    }
    // Snap to the nearest edge, AssistiveTouch-style. The single storage
    // write happens here, not during the move.
    persist({
      side: event.clientX < window.innerWidth / 2 ? 'left' : 'right',
      bottom: clampBottom(drag.startBottom - (event.clientY - drag.startY)),
    })
    setDragging(false)
  }

  function onPointerUp(event: React.PointerEvent): void {
    endDrag(event, false)
  }

  function onPointerCancel(event: React.PointerEvent): void {
    // Calls, gesture takeovers and lost capture must never wedge the button.
    endDrag(event, true)
  }

  const spring = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 480, damping: 34 }

  const actions = [
    {
      key: 'ai',
      label: 'Add with AI',
      icon: <Sparkle size={20} weight="bold" />,
      onClick: () => {
        setOpen(false)
        onAddAi()
      },
    },
    ...(hasWords
      ? [
          {
            key: 'select',
            label: 'Select',
            icon: <SquaresFour size={20} />,
            onClick: () => {
              setOpen(false)
              onSelect()
            },
          },
        ]
      : []),
  ]

  // Portal to the body: `position: fixed` inside the route's entrance
  // transform would otherwise be relative to the animating page and the
  // button visibly jumped to its corner once the animation finished.
  return createPortal(
    <motion.div
      ref={containerRef}
      className={[
        'fixed z-30 flex flex-col-reverse items-end gap-2',
        locked || !spot
          ? 'bottom-[calc(var(--bottom-nav-h)+24px)] right-4 md:bottom-8 md:right-6'
          : '',
      ].join(' ')}
      style={
        !locked && spot
          ? {
              bottom: spot.bottom,
              [spot.side === 'left' ? 'left' : 'right']: EDGE_PX,
              // Instant follow under the finger, smooth glide on snap.
              transition:
                dragging || reduceMotion
                  ? undefined
                  : 'bottom 0.25s ease-out, left 0.25s ease-out, right 0.25s ease-out',
            }
          : undefined
      }
      animate={dragging && !reduceMotion ? { scale: 1.08 } : { scale: 1 }}
      transition={spring}
    >
      <motion.button
        type="button"
        aria-label={open ? 'Close actions' : 'Add words or select'}
        aria-expanded={open}
        aria-haspopup="menu"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onClick={() => {
          if (tapHandledRef.current) {
            tapHandledRef.current = false
            return
          }
          setOpen((value) => !value)
        }}
        whileTap={reduceMotion ? undefined : { scale: 0.92 }}
        // Blocks the browser's scroll/zoom takeover for gestures starting on
        // the button — without this phones scroll instead of dragging.
        // Only when movable; locked keeps default touch behaviour.
        style={locked ? undefined : { touchAction: 'none' }}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-on-accent shadow-card transition-colors hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <motion.span animate={{ rotate: open ? 45 : 0 }} transition={spring}>
          <Plus size={26} weight="bold" />
        </motion.span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.ul
            initial="hidden"
            animate="show"
            exit="hidden"
            variants={{
              hidden: {},
              show: { transition: { staggerChildren: reduceMotion ? 0 : 0.05 } },
            }}
            className="flex flex-col-reverse items-end gap-2"
            aria-label="Library actions"
          >
            {actions.map((action) => (
              <motion.li
                key={action.key}
                variants={{
                  hidden: { opacity: 0, y: reduceMotion ? 0 : 12, scale: 0.9 },
                  show: { opacity: 1, y: 0, scale: 1, transition: spring },
                }}
              >
                <button
                  type="button"
                  onClick={action.onClick}
                  className="flex items-center gap-2 rounded-full border border-border bg-surface py-2.5 pl-4 pr-5 text-md font-semibold shadow-card hover:border-accent"
                >
                  {action.icon}
                  {action.label}
                </button>
              </motion.li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </motion.div>,
    document.body,
  )
}
