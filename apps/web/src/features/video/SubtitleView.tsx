import { ArrowDown, ArrowsHorizontal, ArrowsOutCardinal } from '@phosphor-icons/react'
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type { CaptionCue, SubtitleTap } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { cueAtTime, cueContext, cueWindow } from '../../lib/captions'
import { setSubtitleFollow } from '../settings/settingsSlice'
import type { PersianResult } from './persian'
import { SubtitleText, type TappedSeparable } from './SubtitleText'
import {
  DEFAULT_SUBTITLE_LAYOUT,
  DEFAULT_SUBTITLE_WIDTH,
  SUBTITLE_WIDTH_MAX,
  SUBTITLE_WIDTH_MIN,
  type SubtitleLayout,
} from './subtitleLayout'

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

interface SubtitleViewProps {
  cues: CaptionCue[]
  /** Current playback position in seconds. */
  time: number
  mode: 'overlay' | 'lines'
  /** Lines shown below the video in lines mode. */
  lines: number
  /**
   * Cues kept visible on the video overlay (1-5), including the active cue.
   * Earlier cues stay tappable after they were spoken.
   */
  overlayLines?: number
  /** Per-video placement and text size for the overlaid cue. */
  layout?: SubtitleLayout
  /** Called continuously while dragging and once more (`commit`) on release. */
  onLayoutChange?: (layout: SubtitleLayout, commit?: boolean) => void
  /** Temporary edit mode that reveals the drag handle on touch screens. */
  moveMode?: boolean
  onMoveModeChange?: (active: boolean) => void
  tap: SubtitleTap
  onLookup: (selection: string, sentence: string, cue?: string) => void
  onQueue: (
    surface: string,
    sentence: string,
    separable?: TappedSeparable | null,
    atTime?: number,
    cue?: string,
  ) => void
  onExplainPersian: (
    word: string,
    selection: string,
    sentence: string,
    cue?: string,
  ) => Promise<PersianResult>
  onSeek: (time: number) => void
  /** Key of the single open Persian bubble (null when none). Owned by the page. */
  openBubbleKey: string | null
  onBubbleKeyChange: (key: string | null) => void
  /** Current video's bucket; keeps queues/caches isolated per video. */
  videoKey?: string | null
}

/**
 * Subtitles two ways: overlaid on the video (one synced cue) or as the last
 * N lines below it. Both render tappable words; both are selectable so the
 * global selection toolbar explains dragged phrases with sentence context.
 */
export function SubtitleView({
  cues,
  time,
  mode,
  lines,
  overlayLines = 1,
  layout = DEFAULT_SUBTITLE_LAYOUT,
  onLayoutChange,
  moveMode = false,
  onMoveModeChange,
  tap,
  onLookup,
  onQueue,
  onExplainPersian,
  onSeek,
  openBubbleKey,
  onBubbleKeyChange,
  videoKey,
}: SubtitleViewProps) {
  const dispatch = useAppDispatch()
  const follow = useAppSelector((state) => state.settings.subtitleFollow)
  const subtitleBlur = useAppSelector((state) => state.settings.subtitleBlur)
  const active = cueAtTime(cues, time)
  const currentRef = useRef<HTMLLIElement | null>(null)
  const overlayRef = useRef<HTMLDivElement | null>(null)
  const [dragging, setDragging] = useState(false)
  const [resizing, setResizing] = useState(false)
  const latestLayoutRef = useRef(layout)
  latestLayoutRef.current = layout
  const width = clamp(
    layout.width ?? DEFAULT_SUBTITLE_WIDTH,
    SUBTITLE_WIDTH_MIN,
    SUBTITLE_WIDTH_MAX,
  )
  const resizeRef = useRef<{
    pointerId: number
    startX: number
    startWidth: number
    stageWidth: number
    layout: SubtitleLayout
  } | null>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    centerX: number
    centerY: number
    width: number
    height: number
    stage: { left: number; top: number; width: number; height: number }
    layout: SubtitleLayout
  } | null>(null)

  // The temporary move mode must not leave a handle floating on the video
  // forever: hide it after a few seconds if the reader changes their mind.
  useEffect(() => {
    if (!moveMode || dragging || !onMoveModeChange) return
    const timer = window.setTimeout(() => onMoveModeChange(false), 10000)
    return () => window.clearTimeout(timer)
  }, [dragging, moveMode, onMoveModeChange])

  /** Pointer drag on the grip: exact placement, clamped inside the stage. */
  function startDrag(event: ReactPointerEvent<HTMLButtonElement>): void {
    const box = overlayRef.current
    const stage = box?.parentElement
    if (!box || !stage || !onLayoutChange) return
    const stageRect = stage.getBoundingClientRect()
    const boxRect = box.getBoundingClientRect()
    if (stageRect.width <= 0 || stageRect.height <= 0) return
    event.preventDefault()
    event.stopPropagation()
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId)
    } catch {
      /* pointer capture is unavailable in some browsers */
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      centerX: boxRect.left + boxRect.width / 2,
      centerY: boxRect.top + boxRect.height / 2,
      width: boxRect.width,
      height: boxRect.height,
      stage: {
        left: stageRect.left,
        top: stageRect.top,
        width: stageRect.width,
        height: stageRect.height,
      },
      layout,
    }
    latestLayoutRef.current = layout
    setDragging(true)
  }

  function moveDrag(event: ReactPointerEvent<HTMLButtonElement>): void {
    const drag = dragRef.current
    if (!drag || event.pointerId !== drag.pointerId) return
    event.preventDefault()
    const halfWidth = drag.width / 2
    const halfHeight = drag.height / 2
    // Keep the grip reachable inside the stage, not just the text box.
    const marginX = 14
    const marginTop = 32
    const marginBottom = 8
    const centerX = clamp(
      drag.centerX + event.clientX - drag.startX,
      drag.stage.left + halfWidth + marginX,
      drag.stage.left + drag.stage.width - halfWidth - marginX,
    )
    const centerY = clamp(
      drag.centerY + event.clientY - drag.startY,
      drag.stage.top + halfHeight + marginTop,
      drag.stage.top + drag.stage.height - halfHeight - marginBottom,
    )
    const next: SubtitleLayout = {
      ...drag.layout,
      x: Math.round(((centerX - drag.stage.left) / drag.stage.width) * 10000) / 100,
      y: Math.round(((centerY - drag.stage.top) / drag.stage.height) * 10000) / 100,
    }
    latestLayoutRef.current = next
    onLayoutChange?.(next, false)
  }

  function endDrag(event: ReactPointerEvent<HTMLButtonElement>): void {
    const drag = dragRef.current
    if (!drag || event.pointerId !== drag.pointerId) return
    dragRef.current = null
    setDragging(false)
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId)
    } catch {
      /* already released */
    }
    onLayoutChange?.(latestLayoutRef.current, true)
    // One drag is usually the whole adjustment; restore the clean reading view.
    if (moveMode) onMoveModeChange?.(false)
  }

  /** Horizontal resize: the box grows around its centre, so the cue stays put. */
  function startResize(event: ReactPointerEvent<HTMLButtonElement>): void {
    const box = overlayRef.current
    const stage = box?.parentElement
    if (!box || !stage || !onLayoutChange) return
    const stageRect = stage.getBoundingClientRect()
    if (stageRect.width <= 0) return
    event.preventDefault()
    event.stopPropagation()
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId)
    } catch {
      /* pointer capture is unavailable in some browsers */
    }
    resizeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: width,
      stageWidth: stageRect.width,
      layout,
    }
    latestLayoutRef.current = layout
    setResizing(true)
  }

  function moveResize(event: ReactPointerEvent<HTMLButtonElement>): void {
    const resize = resizeRef.current
    if (!resize || event.pointerId !== resize.pointerId) return
    event.preventDefault()
    // The centre is fixed, so the pointer moving the right edge by dx widens
    // the box by 2·dx in stage percentages.
    const delta = ((event.clientX - resize.startX) / resize.stageWidth) * 200
    const next: SubtitleLayout = {
      ...resize.layout,
      width: Math.round(clamp(resize.startWidth + delta, SUBTITLE_WIDTH_MIN, SUBTITLE_WIDTH_MAX)),
    }
    latestLayoutRef.current = next
    onLayoutChange?.(next, false)
  }

  function endResize(event: ReactPointerEvent<HTMLButtonElement>): void {
    const resize = resizeRef.current
    if (!resize || event.pointerId !== resize.pointerId) return
    resizeRef.current = null
    setResizing(false)
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId)
    } catch {
      /* already released */
    }
    onLayoutChange?.(latestLayoutRef.current, true)
    if (moveMode) onMoveModeChange?.(false)
  }

  useEffect(() => {
    if (mode === 'lines' && follow) currentRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [active, mode, follow])

  /** The user took the scroll into their own hands: stop yanking them back. */
  function pauseFollow(): void {
    if (follow) dispatch(setSubtitleFollow(false))
  }

  function resumeFollow(): void {
    dispatch(setSubtitleFollow(true))
  }

  if (mode === 'overlay') {
    if (active === -1) return null
    // Keep earlier cues on screen for a few lines so a quickly spoken word can
    // still be tapped after it left the active cue. The active cue is last.
    const visible = cueWindow(cues, time, Math.max(1, overlayLines))
    // The grips are an editing affordance: they exist only for the duration of
    // a deliberate Move session, never as permanent chrome over the picture.
    const gripsVisible = dragging || resizing || moveMode
    return (
      <div
        ref={overlayRef}
        data-selectable
        data-subtitle-x={layout.x}
        data-subtitle-y={layout.y}
        data-subtitle-font-size={layout.fontSize}
        data-subtitle-width={width}
        data-subtitle-move-mode={moveMode ? 'true' : 'false'}
        className={`pointer-events-none absolute z-10 max-w-[calc(100%-1rem)] ${
          dragging || resizing ? 'select-none' : ''
        }`}
        style={{
          left: `${layout.x}%`,
          top: `${layout.y}%`,
          width: `${width}%`,
          transform: 'translate(-50%, -50%)',
        }}
      >
        <div
          className={`group relative pointer-events-auto rounded-lg transition-shadow ${
            gripsVisible ? 'ring-2 ring-accent/35 ring-offset-2 ring-offset-black/30' : ''
          }`}
        >
          {gripsVisible && (
            <>
              <button
                type="button"
                aria-label="Drag subtitles"
                title="Drag subtitles"
                className={`subtitle-drag-grip absolute -top-7 left-1/2 z-20 inline-flex h-7 w-7 -translate-x-1/2 touch-none items-center justify-center rounded-full border border-white/15 bg-[#0b0e14]/90 text-white/80 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md hover:text-white ${
                  dragging ? 'cursor-grabbing' : 'cursor-grab'
                }`}
                onPointerDown={startDrag}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
              >
                <ArrowsOutCardinal size={14} weight="bold" />
              </button>
              <button
                type="button"
                aria-label="Resize subtitles"
                title="Drag to resize subtitles"
                className={`subtitle-resize-grip absolute right-0 top-1/2 z-20 inline-flex h-8 w-8 -translate-y-1/2 touch-none cursor-ew-resize items-center justify-center rounded-full border border-white/15 bg-[#0b0e14]/90 text-white/80 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md hover:text-white`}
                onPointerDown={startResize}
                onPointerMove={moveResize}
                onPointerUp={endResize}
                onPointerCancel={endResize}
              >
                <ArrowsHorizontal size={14} weight="bold" />
              </button>
            </>
          )}
          <div
            className={[
              'w-full max-w-[min(100%,56rem)] space-y-0.5 rounded-lg bg-black/75 px-3 py-1.5 text-center shadow-[0_8px_30px_rgba(0,0,0,0.55)] ring-1 ring-white/10',
              subtitleBlur ? 'backdrop-blur-md' : '',
            ].join(' ')}
          >
            {visible.map((index) => {
              const cue = cues[index]!
              const current = index === active
              return (
                <p
                  key={`${cue.start}-${index}`}
                  data-active-cue={current ? 'true' : undefined}
                  className={[
                    'font-medium leading-snug text-balance',
                    current ? 'text-white' : 'text-white/55',
                  ].join(' ')}
                  style={{ fontSize: `${layout.fontSize}px` }}
                >
                  <SubtitleText
                    text={cue.text}
                    sentence={cueContext(cues, index)}
                    nextCue={cues[index + 1]?.text}
                    tap={tap}
                    onLookup={onLookup}
                    onQueue={(surface, tappedSentence, separable, tappedCue) =>
                      onQueue(surface, tappedSentence, separable, cue.start, tappedCue)
                    }
                    onExplainPersian={onExplainPersian}
                    openBubbleKey={openBubbleKey}
                    onBubbleKeyChange={onBubbleKeyChange}
                    videoKey={videoKey}
                    tone={mode === 'overlay' ? 'video' : 'page'}
                  />
                </p>
              )
            })}
          </div>
        </div>
      </div>
    )
  }

  const visible = cueWindow(cues, time, lines)
  return (
    <div className="mt-3">
      {!follow && (
        <div className="mb-2 flex justify-center">
          <button
            type="button"
            className="btn btn-soft min-h-9 gap-1 px-3 text-sm"
            onClick={resumeFollow}
          >
            <ArrowDown size={16} weight="bold" />
            Current line
          </button>
        </div>
      )}
      <ul
        data-selectable
        className="space-y-2"
        aria-label="Subtitles"
        onWheel={pauseFollow}
        onTouchMove={pauseFollow}
      >
        {visible.map((index) => {
          const cue = cues[index]!
          const isActive = index === active
          return (
            <li
              key={`${cue.start}-${index}`}
              ref={isActive ? currentRef : undefined}
              className={[
                'card cursor-pointer p-3 transition-colors',
                isActive ? 'border-accent' : '',
              ].join(' ')}
              onClick={(event: MouseEvent<HTMLLIElement>) => {
                // Word taps open the lookup menu; only bare cue taps seek.
                if ((event.target as HTMLElement).closest('button, [role="menu"]')) return
                onSeek(cue.start + 0.01)
              }}
            >
              <p className="text-[15px] leading-relaxed">
                <SubtitleText
                  text={cue.text}
                  sentence={cueContext(cues, index)}
                  nextCue={cues[index + 1]?.text}
                  tap={tap}
                  onLookup={onLookup}
                  onQueue={(surface, tappedSentence, separable, tappedCue) =>
                    onQueue(surface, tappedSentence, separable, cue.start, tappedCue)
                  }
                  onExplainPersian={onExplainPersian}
                  openBubbleKey={openBubbleKey}
                  onBubbleKeyChange={onBubbleKeyChange}
                  videoKey={videoKey}
                />
              </p>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
