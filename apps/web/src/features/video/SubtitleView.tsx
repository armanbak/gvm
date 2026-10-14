import { useEffect, useRef, type MouseEvent } from 'react'
import type { CaptionCue, SubtitleTap } from '@wortschatz/shared'
import { cueAtTime, cueContext, cueWindow } from '../../lib/captions'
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
  onExplainPersian: (surface: string, sentence: string) => Promise<PersianResult>
  onSeek: (time: number) => void
  /** Key of the single open Persian bubble (null when none). Owned by the page. */
  openBubbleKey: string | null
  onBubbleKeyChange: (key: string | null) => void
}

/**
 * Subtitles two ways: overlaid on the video (one synced cue) or as the last
 * N lines below it. Both render tappable words; both are selectable so the
 * global selection toolbar explains dragged phrases with sentence context.
 */
export function SubtitleView({ cues, time, mode, lines, tap, onLookup, onQueue, onExplainPersian, onSeek, openBubbleKey, onBubbleKeyChange }: SubtitleViewProps) {
  const active = cueAtTime(cues, time)
  const currentRef = useRef<HTMLLIElement | null>(null)

  useEffect(() => {
    if (mode === 'lines') currentRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [active, mode])

  if (mode === 'overlay') {
    const cue = active === -1 ? null : cues[active]
    if (!cue) return null
    return (
      <div
        data-selectable
        className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center"
      >
        <p className="pointer-events-auto max-w-full rounded-control bg-black/60 px-3 py-2 text-center text-[17px] leading-snug text-white backdrop-blur-md">
          <SubtitleText
            text={cue.text}
            sentence={cueContext(cues, active)}
            tap={tap}
            onLookup={onLookup}
            onQueue={onQueue}
            onExplainPersian={onExplainPersian}
            openBubbleKey={openBubbleKey}
            onBubbleKeyChange={onBubbleKeyChange}
          />
        </p>
      </div>
    )
  }

  const visible = cueWindow(cues, time, lines)
  return (
    <ul data-selectable className="mt-3 space-y-2" aria-label="Subtitles">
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
                tap={tap}
                onLookup={onLookup}
                onQueue={onQueue}
                onExplainPersian={onExplainPersian}
                openBubbleKey={openBubbleKey}
                onBubbleKeyChange={onBubbleKeyChange}
              />
            </p>
          </li>
        )
      })}
    </ul>
  )
}
