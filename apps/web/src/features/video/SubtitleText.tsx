import { useState } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { ListPlus, Sparkle, X } from '@phosphor-icons/react'
import { recombineSeparableVerb, type SubtitleTap } from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { Spinner } from '../../components/ui/Spinner'
import { type PersianResult } from './persian'

interface WordToken {
  key: string
  leading: string
  word: string
  trailing: string
}

/** Splits cue text into clickable words, keeping punctuation unclickable. */
export function tokenize(text: string): WordToken[] {
  const tokens: WordToken[] = []
  let index = 0
  for (const chunk of text.split(/(\s+)/)) {
    if (!chunk) continue
    if (/^\s+$/.test(chunk)) {
      tokens.push({ key: `s${index}`, leading: '', word: '', trailing: chunk })
      index += 1
      continue
    }
    const match = /^([^\p{L}\p{N}]*)([\p{L}\p{N}][\p{L}\p{N}'’-]*)([^\p{L}\p{N}]*)$/u.exec(chunk)
    if (match) {
      tokens.push({ key: `w${index}`, leading: match[1] ?? '', word: match[2] ?? '', trailing: match[3] ?? '' })
    } else {
      tokens.push({ key: `p${index}`, leading: '', word: '', trailing: chunk })
    }
    index += 1
  }
  return tokens
}

interface SubtitleTextProps {
  text: string
  /** The cue plus its neighbours: lookup context and separable detection. */
  sentence: string
  /** What a tap does: instant Persian bubble, queue only, or ask menu. */
  tap: SubtitleTap
  onLookup: (selection: string, sentence: string) => void
  onQueue: (surface: string, sentence: string) => void
  /** Main-meaning Persian for the bubble; error names the miss with a retry. */
  onExplainPersian: (surface: string, sentence: string) => Promise<PersianResult>
}

const ITEM =
  'flex cursor-pointer select-none items-center gap-2 rounded-[9px] px-3 py-2 text-sm font-medium outline-none data-[highlighted]:bg-surface-2'

interface Bubble {
  word: string
  selection: string
  persian: string | null
  error: string | null
  loading: boolean
}

/**
 * One cue as tappable words. Split separable verbs ("fange … an") are
 * recombined before any lookup, with the sentence as context so the AI can
 * overrule a bad guess.
 */
export function SubtitleText({ text, sentence, tap, onLookup, onQueue, onExplainPersian }: SubtitleTextProps) {
  const [bubble, setBubble] = useState<Bubble | null>(null)
  // Silently prefetched meanings land here; the bubble reads them first so
  // repeat taps open instantly without another network round-trip.
  const queuedPersian = useAppSelector((state) => state.videoQueue)

  function recombined(word: string): string {
    return recombineSeparableVerb(word, sentence)
  }

  function explainWord(word: string, selection: string): void {
    setBubble({ word, selection, persian: null, error: null, loading: true })
    void onExplainPersian(selection, sentence).then((result) =>
      setBubble((current) =>
        current && current.word === word
          ? { word, selection, persian: result.persian, error: result.error, loading: false }
          : current,
      ),
    )
  }

  function tapWord(word: string): void {
    if (tap === 'queue') {
      onQueue(word, sentence)
      return
    }
    if (tap === 'persian') {
      onQueue(word, sentence)
      const selection = recombined(word)
      const hit = queuedPersian.find(
        (item) => item.surface.toLowerCase() === word.toLowerCase(),
      )
      if (hit?.persianStatus === 'ready' && hit.persian) {
        setBubble({ word, selection, persian: hit.persian, error: null, loading: false })
        return
      }
      explainWord(word, selection)
    }
  }

  function wordButton(token: WordToken) {
    if (tap === 'ask') {
      const selection = recombined(token.word)
      const split = selection !== token.word
      return (
        <Menu.Root>
          <Menu.Trigger asChild>
            <button
              type="button"
              className="rounded px-0.5 font-medium underline decoration-dotted decoration-muted underline-offset-4 hover:bg-surface-2 hover:no-underline"
              aria-label={`Look up ${token.word}`}
            >
              {token.word}
            </button>
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content
              sideOffset={6}
              align="start"
              className="z-50 min-w-48 rounded-card border border-border bg-surface p-1 shadow-card"
            >
              <Menu.Item
                className={ITEM}
                onSelect={() => onLookup(selection, sentence)}
              >
                <Sparkle size={16} weight="bold" />
                {split ? `Meaning: ${selection}` : 'Meaning'}
              </Menu.Item>
              <Menu.Item className={ITEM} onSelect={() => onQueue(token.word, sentence)}>
                <ListPlus size={16} weight="bold" />
                Add to queue
              </Menu.Item>
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
      )
    }
    return (
      <button
        type="button"
        className="rounded px-0.5 font-medium underline decoration-dotted decoration-muted underline-offset-4 hover:bg-surface-2 hover:no-underline"
        aria-label={tap === 'persian' ? `Show Persian meaning of ${token.word}` : `Queue ${token.word}`}
        onClick={() => tapWord(token.word)}
      >
        {token.word}
      </button>
    )
  }

  return (
    <span className="relative min-w-0">
      {tokenize(text).map((token) => {
        if (!token.word) return <span key={token.key}>{token.trailing || ' '}</span>
        return (
          <span key={token.key}>
            {token.leading}
            {wordButton(token)}
            {token.trailing}
          </span>
        )
      })}
      {bubble && (
        <span
          role="dialog"
          aria-label={`Persian meaning of ${bubble.word}`}
          className="absolute bottom-full left-1/2 z-10 mb-2 block w-56 -translate-x-1/2 rounded-control border border-border bg-surface p-3 text-left shadow-card"
        >
          <span className="flex items-start justify-between gap-2">
            <span className="min-w-0 flex-1 truncate font-semibold">{bubble.word}</span>
            <button
              type="button"
              className="icon-btn h-7 w-7 shrink-0"
              aria-label="Close meaning"
              onClick={() => setBubble(null)}
            >
              <X size={14} />
            </button>
          </span>
          {bubble.loading ? (
            <span className="mt-2 flex justify-center py-2">
              <Spinner size={18} />
            </span>
          ) : bubble.persian ? (
            <span dir="rtl" lang="fa" className="fa mt-1 block text-right">
              {bubble.persian}
            </span>
          ) : (
            <>
              <span className="mt-1 block text-sm text-muted italic">
                {bubble.error ?? 'Nothing came back.'}
              </span>
              <button
                type="button"
                className="btn btn-ghost mt-2 min-h-9 w-full px-2 text-sm"
                onClick={() => explainWord(bubble.word, bubble.selection)}
              >
                Retry
              </button>
            </>
          )}
          <span className="mt-1 block text-xs text-muted">Queued for the full entry.</span>
          <button
            type="button"
            className="btn btn-ghost mt-2 min-h-9 w-full px-2 text-sm"
            onClick={() => {
              onLookup(bubble.selection, sentence)
              setBubble(null)
            }}
          >
            Full meaning
          </button>
        </span>
      )}
    </span>
  )
}
