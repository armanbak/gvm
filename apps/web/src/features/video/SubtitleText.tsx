import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { X } from '@phosphor-icons/react'
import { detectSeparableVerb, separableSplitLabel, type SubtitleTap } from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { Spinner } from '../../components/ui/Spinner'
import { type PersianResult } from './persian'
import { readPersianCache } from './persianCache'
import { queueForVideo } from './queueSlice'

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

/** Tap-time separable detection travelling into the queue with the word. */
export interface TappedSeparable {
  infinitive: string
  particle: string
}

interface SubtitleTextProps {
  text: string
  /** The cue plus its neighbours: lookup context and separable detection. */
  sentence: string
  /** Next cue's text: verb and particle often split across the line break. */
  nextCue?: string
  /** What a tap does: instant Persian (+queue), Persian only, queue only, or library-first. */
  tap: SubtitleTap
  onLookup: (selection: string, sentence: string) => void
  onQueue: (surface: string, sentence: string, separable?: TappedSeparable | null) => void
  /** Main-meaning Persian for the bubble; error names the miss with a retry. */
  onExplainPersian: (word: string, selection: string, sentence: string) => Promise<PersianResult>
  /**
   * The key of the single open bubble owned by the parent (null when none).
   * Only the owning instance renders its bubble, so opening one closes the
   * others — including bubbles in other cues.
   */
  openBubbleKey: string | null
  onBubbleKeyChange: (key: string | null) => void
  /** Current video's bucket; keeps queues/caches isolated per video. */
  videoKey?: string | null
}

interface Anchor {
  top: number
  right: number
  bottom: number
  left: number
  width: number
}

interface Bubble {
  word: string
  selection: string
  /** Split display, e.g. "fange … an → anfangen"; null when no split found. */
  splitLabel: string | null
  persian: string | null
  persianNote: string | null
  source: 'library' | 'ai' | null
  error: string | null
  loading: boolean
  anchor: Anchor
}

function anchorFrom(target: HTMLElement): Anchor {
  const rect = target.getBoundingClientRect()
  return {
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    left: rect.left,
    width: rect.width,
  }
}

/**
 * One cue as tappable words. Split separable verbs ("fange … an") are
 * recombined before any lookup, with the sentence as context so the AI can
 * overrule a bad guess.
 */
export function SubtitleText({
  text,
  sentence,
  nextCue,
  tap,
  onLookup,
  onQueue,
  onExplainPersian,
  openBubbleKey,
  onBubbleKeyChange,
  videoKey,
}: SubtitleTextProps) {
  const [bubble, setBubble] = useState<Bubble | null>(null)
  // Unique per rendered cue: the parent matches it against the single open
  // key, so only one instance's bubble is ever visible.
  const bubbleKey = useId()
  const isOpen = openBubbleKey === bubbleKey
  // Looked-up meanings land here; the bubble reads them first so
  // repeat taps open instantly without another network round-trip.
  const allQueue = useAppSelector((state) => state.videoQueue)
  const queuedPersian = useMemo(
    () => (videoKey ? queueForVideo(allQueue, videoKey) : allQueue),
    [allQueue, videoKey],
  )

  // A bubble outliving its cue (seek unmounts it) must not wedge the video
  // paused: closing on unmount resumes playback.
  const onBubbleKeyChangeRef = useRef(onBubbleKeyChange)
  onBubbleKeyChangeRef.current = onBubbleKeyChange
  const openRef = useRef(false)
  openRef.current = isOpen && bubble !== null
  useEffect(
    () => () => {
      if (openRef.current) onBubbleKeyChangeRef.current(null)
    },
    [],
  )

  function closeBubble(): void {
    setBubble(null)
    onBubbleKeyChange(null)
  }

  function detected(word: string) {
    return detectSeparableVerb(word, sentence, text, nextCue)
  }

  function recombined(word: string): string {
    return detected(word)?.infinitive ?? word
  }

  /** "fange … an → anfangen" when a split verb is detected, else null. */
  function splitLabelFor(word: string): string | null {
    return separableSplitLabel(word, sentence, text, nextCue)
  }

  /** Tap-time detection travelling into the queue; null when no split. */
  function tappedSeparable(word: string): TappedSeparable | null {
    const hit = detected(word)
    if (!hit || hit.infinitive.toLowerCase() === word.toLowerCase()) return null
    return { infinitive: hit.infinitive, particle: hit.particle }
  }

  // Per cue instance: rapid re-taps of the same word+sentence reuse one
  // request, and a hover prefetch's answer stays cached so the later tap
  // opens instantly. Failed answers are dropped so Retry always refetches.
  const persianCacheRef = useRef<Map<string, Promise<PersianResult>>>(new Map())
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current)
    },
    [],
  )

  function requestKey(selection: string): string {
    return `${selection.toLowerCase()}|||${sentence}`
  }

  /** One request per selection+sentence; successful answers outlive the call. */
  function requestPersian(key: string, word: string, selection: string): Promise<PersianResult> {
    const persistent = readPersianCache(videoKey, selection, sentence)
    if (persistent) return Promise.resolve(persistent)
    const cached = persianCacheRef.current.get(key)
    if (cached) return cached
    const pending = onExplainPersian(word, selection, sentence)
    const cache = persianCacheRef.current
    if (cache.size >= 32) {
      const oldest = cache.keys().next().value
      if (oldest !== undefined) cache.delete(oldest)
    }
    cache.set(key, pending)
    void pending.then((result) => {
      const failed = result.persian === null || result.error !== null
      if (failed && cache.get(key) === pending) cache.delete(key)
    })
    return pending
  }

  function showResult(
    word: string,
    selection: string,
    splitLabel: string | null,
    anchor: Anchor,
    result: PersianResult,
  ): void {
    setBubble({
      word,
      selection,
      splitLabel,
      persian: result.persian,
      persianNote: result.persianNote,
      source: result.source ?? null,
      error: result.error,
      loading: false,
      anchor,
    })
    onBubbleKeyChange(bubbleKey)
  }

  function explainWord(word: string, selection: string, anchor: Anchor): void {
    const splitLabel = splitLabelFor(word)
    const cached = readPersianCache(videoKey, selection, sentence)
    if (cached) {
      showResult(word, selection, splitLabel, anchor, cached)
      return
    }
    setBubble({
      word,
      selection,
      splitLabel,
      persian: null,
      persianNote: null,
      source: null,
      error: null,
      loading: true,
      anchor,
    })
    // Opening here replaces any other open bubble (single-bubble rule).
    onBubbleKeyChange(bubbleKey)
    const pending = requestPersian(requestKey(selection), word, selection)
    void pending.then((result) =>
      setBubble((current) =>
        current && current.word === word
          ? {
              word,
              selection,
              splitLabel,
              persian: result.persian,
              persianNote: result.persianNote,
              source: result.source ?? null,
              error: result.error,
              loading: false,
              anchor: current.anchor,
            }
          : current,
      ),
    )
  }

  /** Hover/focus prefetch: an answer a later tap reuses, so the bubble opens instantly. */
  function prefetchWord(word: string): void {
    if (tap !== 'persian' && tap !== 'persian_only' && tap !== 'library_first') return
    const hit = queuedPersian.find(
      (item) => item.surface.toLowerCase() === word.toLowerCase(),
    )
    const fresh = hit && (!hit.persianSentence || hit.persianSentence === sentence) ? hit : null
    if (fresh?.persianStatus === 'ready' || fresh?.persianStatus === 'loading') return
    const selection = recombined(word)
    if (readPersianCache(videoKey, selection, sentence)) return
    const key = requestKey(selection)
    if (persianCacheRef.current.has(key)) return
    requestPersian(key, word, selection)
  }

  function schedulePrefetch(word: string): void {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current)
    hoverTimerRef.current = setTimeout(() => prefetchWord(word), 250)
  }

  function cancelPrefetch(): void {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current)
      hoverTimerRef.current = null
    }
  }

  function tapWord(word: string, event: ReactMouseEvent<HTMLButtonElement>): void {
    const anchor = anchorFrom(event.currentTarget)
    if (tap === 'queue') {
      onQueue(word, sentence, tappedSeparable(word))
      return
    }
    if (tap === 'persian' || tap === 'persian_only' || tap === 'library_first') {
      // 'persian' also queues for the full entry; the instant-only choices just
      // show the bubble. 'library_first' checks the saved library before AI.
      if (tap === 'persian') onQueue(word, sentence, tappedSeparable(word))
      const selection = recombined(word)
      const persisted = readPersianCache(videoKey, selection, sentence)
      if (persisted) {
        showResult(word, selection, splitLabelFor(word), anchor, persisted)
        return
      }
      const hit = queuedPersian.find(
        (item) => item.surface.toLowerCase() === word.toLowerCase(),
      )
      // Cached meanings are sentence-bound: polysemous words must not reuse a
      // translation from a different sentence.
      const fresh = hit && (!hit.persianSentence || hit.persianSentence === sentence) ? hit : null
      if (fresh?.persianStatus === 'ready' && fresh.persian) {
        const result: PersianResult = {
          persian: fresh.persian,
          persianNote: fresh.persianNote ?? null,
          error: null,
          source: 'ai',
        }
        showResult(word, selection, splitLabelFor(word), anchor, result)
        return
      }
      explainWord(word, selection, anchor)
    }
  }

  function wordButton(token: WordToken) {
    const prefetchable = tap === 'persian' || tap === 'persian_only' || tap === 'library_first'
    return (
      <button
        type="button"
        className="rounded px-0.5 font-medium underline decoration-dotted decoration-muted underline-offset-4 hover:bg-surface-2 hover:no-underline"
        aria-label={prefetchable ? `Show Persian meaning of ${token.word}` : `Queue ${token.word}`}
        onClick={(event) => tapWord(token.word, event)}
        onMouseEnter={prefetchable ? () => schedulePrefetch(token.word) : undefined}
        onMouseLeave={prefetchable ? cancelPrefetch : undefined}
        onFocus={prefetchable ? () => schedulePrefetch(token.word) : undefined}
        onBlur={prefetchable ? cancelPrefetch : undefined}
      >
        {token.word}
      </button>
    )
  }

  return (
    <span className="min-w-0">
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
      {isOpen && bubble && (
        <PersianBubble
          bubble={bubble}
          tap={tap}
          onClose={closeBubble}
          onRetry={() => explainWord(bubble.word, bubble.selection, bubble.anchor)}
          onLookup={() => {
            onLookup(bubble.selection, sentence)
            closeBubble()
          }}
        />
      )}
    </span>
  )
}

interface PersianBubbleProps {
  bubble: Bubble
  tap: SubtitleTap
  onClose: () => void
  onRetry: () => void
  onLookup: () => void
}

/**
 * Viewport-aware bubble rendered in a portal. The old absolutely-positioned
 * bubble was clipped by the player's overflow-hidden wrapper; a fixed portal
 * (inside the fullscreen element when one exists) can never be clipped and
 * flips above/below plus clamps horizontally on narrow screens.
 */
function PersianBubble({ bubble, tap, onClose, onRetry, onLookup }: PersianBubbleProps) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [position, setPosition] = useState({ top: -9999, left: -9999 })

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    function place(): void {
      const box = ref.current
      if (!box) return
      const gap = 8
      const margin = 8
      const width = box.offsetWidth
      const height = box.offsetHeight
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth
      const viewportHeight = document.documentElement.clientHeight || window.innerHeight
      let left = bubble.anchor.left + bubble.anchor.width / 2 - width / 2
      left = Math.min(Math.max(margin, left), Math.max(margin, viewportWidth - width - margin))
      let top = bubble.anchor.top - height - gap
      if (top < margin) top = bubble.anchor.bottom + gap
      top = Math.min(Math.max(margin, top), Math.max(margin, viewportHeight - height - margin))
      setPosition({ top, left })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [bubble.anchor, bubble.loading, bubble.persian, bubble.error, bubble.persianNote])

  useEffect(() => {
    function onPointer(event: PointerEvent): void {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose()
    }
    function onKey(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  if (typeof document === 'undefined') return null
  const target = document.fullscreenElement ?? document.body

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={`Persian meaning of ${bubble.word}`}
      data-selectable
      style={{
        position: 'fixed',
        top: position.top,
        left: position.left,
        width: 'min(18rem, calc(100vw - 1rem))',
        maxHeight: 'min(60vh, 24rem)',
        overflowY: 'auto',
      }}
      className="z-[120] rounded-control border border-border bg-surface p-3 text-left shadow-card"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <span className="block truncate font-semibold" title={bubble.splitLabel ?? undefined}>
            {bubble.splitLabel ?? bubble.word}
          </span>
          {bubble.source && (
            <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-wide text-muted">
              {bubble.source === 'library' ? 'From your library' : 'Instant AI'}
            </span>
          )}
        </div>
        <button
          type="button"
          className="icon-btn h-7 w-7 shrink-0"
          aria-label="Close meaning"
          onClick={onClose}
        >
          <X size={14} />
        </button>
      </div>
      {bubble.loading ? (
        <span className="mt-2 flex justify-center py-2">
          <Spinner size={18} />
        </span>
      ) : bubble.persian ? (
        <>
          <span dir="rtl" lang="fa" className="fa mt-1 block text-right">
            {bubble.persian}
          </span>
          {bubble.persianNote && (
            <span dir="rtl" lang="fa" className="fa mt-1 block text-right text-sm text-muted">
              {bubble.persianNote}
            </span>
          )}
        </>
      ) : (
        <>
          <span className="mt-1 block text-sm text-muted italic">
            {bubble.error ?? 'Nothing came back.'}
          </span>
          <button
            type="button"
            className="btn btn-ghost mt-2 min-h-9 w-full px-2 text-sm"
            onClick={onRetry}
          >
            Retry
          </button>
        </>
      )}
      {tap === 'persian' && (
        <span className="mt-1 block text-xs text-muted">Queued for the full entry.</span>
      )}
      <button
        type="button"
        className="btn btn-ghost mt-2 min-h-9 w-full px-2 text-sm"
        onClick={onLookup}
      >
        Full meaning
      </button>
    </div>,
    target,
  )
}
