import { ArrowDown } from '@phosphor-icons/react'
import { useEffect, useRef, type MouseEvent } from 'react'
import type { CaptionCue, SubtitleTap } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { cueAtTime, cueContext, cueWindow } from '../../lib/captions'
import { setSubtitleFollow } from '../settings/settingsSlice'
import type { PersianResult } from './persian'
import { SubtitleText } from './SubtitleText'

interface SubtitleViewProps {
  cues: CaptionCue[]
  /** Current playback position in seconds. */
  time: number
  mode: 'overlay' | 'lines'
  /** Lines shown below the video in lines mode. */
  lines: number
  tap: SubtitleTap
  onLookup: (selection: string, sentence: string) => void
  onQueue: (surface: string, sentence: string) => void
  onExplainPersian: (word: string, selection: string, sentence: string) => Promise<PersianResult>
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
export function SubtitleView({ cues, time, mode, lines, tap, onLookup, onQueue, onExplainPersian, onSeek, openBubbleKey, onBubbleKeyChange, videoKey }: SubtitleViewProps) {
  const dispatch = useAppDispatch()
  const follow = useAppSelector((state) => state.settings.subtitleFollow)
  const active = cueAtTime(cues, time)
  const currentRef = useRef<HTMLLIElement | null>(null)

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
    const cue = active === -1 ? null : cues[active]
    if (!cue) return null
    return (
      <div
        data-selectable
        className="pointer-events-none absolute inset-x-2 bottom-14 flex justify-center sm:bottom-16"
      >
        <p className="pointer-events-auto max-w-[min(100%,56rem)] rounded-sm bg-black/80 px-2.5 py-1 text-center text-[18px] font-medium leading-snug text-white shadow-lg">
          <SubtitleText
            text={cue.text}
            sentence={cueContext(cues, active)}
            nextCue={cues[active + 1]?.text}
            tap={tap}
            onLookup={onLookup}
            onQueue={onQueue}
            onExplainPersian={onExplainPersian}
            openBubbleKey={openBubbleKey}
            onBubbleKeyChange={onBubbleKeyChange}
            videoKey={videoKey}
          />
        </p>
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
                onQueue={onQueue}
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
