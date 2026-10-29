import { X } from '@phosphor-icons/react'
import type { CaptionCue } from '@wortschatz/shared'
import { cueContext } from '../../lib/captions'
import { formatSeconds } from './watch/cards'
import { SubtitleText, type TappedSeparable } from './SubtitleText'
import type { PersianResult } from './persian'

interface TranscriptPanelProps {
  cues: CaptionCue[]
  videoKey: string | null
  onSeek: (time: number) => void
  onQueue: (
    surface: string,
    sentence: string,
    separable?: TappedSeparable | null,
    atTime?: number,
    cue?: string,
  ) => void
  onLookup: (selection: string, sentence: string, cue?: string) => void
  onExplainPersian: (
    word: string,
    selection: string,
    sentence: string,
    cue?: string,
  ) => Promise<PersianResult>
  openBubbleKey: string | null
  onBubbleKeyChange: (key: string | null) => void
  onClose: () => void
}

/**
 * The whole caption track as a readable list. Word taps here always add to the
 * queue, independent of the subtitle tap setting, so the transcript can be
 * mined for vocabulary without opening a Persian bubble on every word.
 */
export function TranscriptPanel({
  cues,
  videoKey,
  onSeek,
  onQueue,
  onLookup,
  onExplainPersian,
  openBubbleKey,
  onBubbleKeyChange,
  onClose,
}: TranscriptPanelProps) {
  return (
    <section
      id="watch-transcript"
      className="rounded-2xl border border-border bg-surface p-4 shadow-sm"
      aria-label="Transcript"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-bold">Transcript</h2>
          <p className="mt-0.5 text-xs text-muted">
            Tap a word to add it to the queue; tap it again to remove it. Queued words stay
            highlighted here and in the subtitles.
          </p>
        </div>
        <button
          type="button"
          className="icon-btn h-8 w-8 shrink-0"
          aria-label="Close transcript"
          onClick={onClose}
        >
          <X size={16} weight="bold" />
        </button>
      </div>

      <ol className="mt-3 max-h-[62vh] space-y-1 overflow-y-auto pr-1">
        {cues.map((cue, index) => {
          const sentence = cueContext(cues, index)
          return (
            <li
              key={`${cue.start}-${index}`}
              className="cursor-pointer rounded-control px-2 py-1.5 transition-colors hover:bg-surface-2"
              onClick={(event) => {
                // Word taps queue; only bare transcript taps seek.
                if ((event.target as HTMLElement).closest('button')) return
                onSeek(cue.start + 0.01)
              }}
            >
              <div className="flex min-w-0 items-start gap-2">
                <button
                  type="button"
                  className="mt-0.5 shrink-0 font-mono text-xs text-muted hover:text-accent-strong"
                  aria-label={`Play from ${formatSeconds(cue.start)}`}
                  onClick={() => onSeek(cue.start + 0.01)}
                >
                  {formatSeconds(cue.start)}
                </button>
                <p className="min-w-0 text-[15px] leading-relaxed">
                  <SubtitleText
                    text={cue.text}
                    sentence={sentence}
                    nextCue={cues[index + 1]?.text}
                    tap="queue"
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
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
