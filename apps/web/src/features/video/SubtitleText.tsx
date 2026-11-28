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
import type { SubtitleTap } from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { Spinner } from '../../components/ui/Spinner'
import { topLayerTarget } from '../../lib/topLayer'
import { contextMeaningFor } from '../ai/contextMeaning'
import { type PersianResult } from './persian'
import { persianCacheKey, readPersianCache } from './persianCache'
import { dedupePersianRequest } from './persianRequests'
import { queueForVideo, queueUnit, queueUnitWords } from './queueSlice'
import { loadCachedResults } from './queueResults'
import { tokenize, type WordToken } from './subtitleTokens'

export { tokenize }

interface SubtitleTextProps {
  text: string
  /** The cue plus its neighbours: lookup context for the sentence sense. */
  sentence: string
  /** What a tap does: instant Persian (+queue), Persian only, or queue only. */
  tap: SubtitleTap
  onLookup: (selection: string, sentence: string, cue?: string) => void
  onQueue: (surface: string, sentence: string, cue?: string) => void
  /** Main-meaning Persian for the bubble; error names the miss with a retry. */
  onExplainPersian: (
    word: string,
    selection: string,
    sentence: string,
    cue?: string,
  ) => Promise<PersianResult>
  /**
   * The key of the single open bubble owned by the parent (null when none).
   * Only the owning instance renders its bubble, so opening one closes the
   * others — including bubbles in other cues.
   */
  openBubbleKey: string | null
  onBubbleKeyChange: (key: string | null) => void
  /** Current video's bucket; keeps queues/caches isolated per video. */
  videoKey?: string | null
  /**
   * Where the cue is rendered. Video subtitles sit on a dark overlay, so their
   * hover and selection colours must not follow the (possibly light) theme
   * surfaces.
   */
  tone?: 'page' | 'video'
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
  persian: string | null
  /** Short Persian explanation of the meaning in this sentence. */
  note: string | null
  /** Recognised full form (separable infinitive, preposition unit or phrase). */
  lemma: string | null
  /** Short Persian note about a split verb or fixed preposition. */
  formNote: string | null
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
 * One cue as tappable words. The lookup sends the tapped surface form exactly
 * as it appears; the model decides from the line whether the verb is separable,
 * takes a fixed preposition, or belongs to a phrase.
 */
export function SubtitleText({
  text,
  sentence,
  tap,
  onLookup,
  onQueue,
  onExplainPersian,
  openBubbleKey,
  onBubbleKeyChange,
  videoKey,
  tone = 'page',
}: SubtitleTextProps) {
  const [bubble, setBubble] = useState<Bubble | null>(null)
  // Unique per rendered cue: the parent matches it against the single open
  // key, so only one instance's bubble is ever visible.
  const bubbleKey = useId()
  const isOpen = openBubbleKey === bubbleKey
  // The selected bubble model scopes local answers: switching models must ask
  // the new one instead of replaying a cached answer from the old one.
  const bubbleModel = useAppSelector((state) => state.settings.bubbleModel)
  // Looked-up meanings land here; the bubble reads them first so
  // repeat taps open instantly without another network round-trip.
  const allQueue = useAppSelector((state) => state.videoQueue)
  const queuedPersian = useMemo(
    () => (videoKey ? queueForVideo(allQueue, videoKey) : allQueue),
    [allQueue, videoKey],
  )
  // Queue rows are sentence-bound. Only mark the same word in the same
  // sentence, so a homonym in another cue does not look queued by mistake.
  // A recognised phrase is its own queue row next to the tapped word, and
  // every word of that phrase stays highlighted.
  const queuedWords = useMemo(() => {
    const words = new Set<string>()
    for (const item of queuedPersian) {
      if (item.sentence !== sentence) continue
      words.add(item.surface.toLocaleLowerCase('de'))
      for (const word of queueUnitWords(queueUnit(item))) words.add(word)
    }
    return words
  }, [queuedPersian, sentence])
  // Toggling acts on the exact entry: tapping "vor" adds the word "vor" even
  // when the phrase "Angst vor" is already queued and highlights it.
  const queuedSurfaces = useMemo(() => {
    const surfaces = new Set<string>()
    for (const item of queuedPersian) {
      if (item.sentence !== sentence) continue
      surfaces.add(item.surface.toLocaleLowerCase('de'))
    }
    return surfaces
  }, [queuedPersian, sentence])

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

  // Per cue instance: rapid re-taps of the same word+sentence reuse one
  // request, and a hover prefetch's answer stays cached so the later tap
  // opens instantly. Failed answers are dropped so Retry always refetches.
  const persianCacheRef = useRef<Map<string, Promise<PersianResult>>>(new Map())
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Words removed by a tap in an instant-only mode still remember that tap, so
  // the next tap puts them back instead of silently doing nothing.
  const removedByTapRef = useRef<Set<string>>(new Set())
  // Bumped whenever the bubble changes owner. A slow answer from the previous
  // word or model must not overwrite the bubble the reader is waiting on now.
  const requestVersionRef = useRef(0)
  const bubbleRef = useRef<Bubble | null>(null)
  bubbleRef.current = bubble
  const modelRef = useRef(bubbleModel)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const explainWordRef = useRef<(word: string, selection: string, anchor: Anchor) => void>(() => {})
  useEffect(
    () => () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current)
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current)
    },
    [],
  )

  // Changing the bubble model while an error or spinner is on screen should
  // simply ask the new model. Without this the old quota message stays open
  // until the reader finds Retry, which looks like model switching is broken.
  useEffect(() => {
    if (modelRef.current === bubbleModel) return
    modelRef.current = bubbleModel
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current)
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null
      const current = bubbleRef.current
      if (!current || current.persian) return
      if (!current.loading && !current.error) return
      explainWordRef.current(current.word, current.selection, current.anchor)
    }, 250)
    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current)
        retryTimerRef.current = null
      }
    }
  }, [bubbleModel])

  function requestKey(selection: string): string {
    // Model-scoped: an in-flight answer from the previous model must not
    // answer a tap made after the reader switched models.
    return `${bubbleModel}|||${persianCacheKey(selection, sentence)}`
  }

  /**
   * A full entry already fetched for this video's queue can answer instantly
   * when it carries the same sentence-specific meaning. This makes a word that
   * was looked up in the queue panel open without another AI round-trip.
   */
  function cachedFullEntry(word: string, selection: string): PersianResult | null {
    if (!videoKey) return null
    const surface = word.toLocaleLowerCase('de')
    const wanted = selection.toLocaleLowerCase('de')
    const hit = loadCachedResults(videoKey).find(({ item }) => {
      if (item.sentence !== sentence) return false
      const unit = queueUnit(item)
      return (
        item.surface.toLocaleLowerCase('de') === surface ||
        unit.toLocaleLowerCase('de') === wanted ||
        queueUnitWords(unit).includes(wanted)
      )
    })
    if (!hit) return null
    // The full entry was generated with this same sentence, so its context
    // meaning is the exact answer. When the context adds nothing new, the main
    // meaning is already the sense in this sentence. Either way the bubble
    // opens instantly instead of paying for another AI round-trip.
    const context = contextMeaningFor(hit.word)
    const mainMeaning = hit.word.meanings.find((meaning) => meaning.isMain) ?? hit.word.meanings[0]
    const main = mainMeaning?.persian ?? null
    const meaning = context ?? main
    if (!meaning) return null
    // The same sentence generated both values, so its context note is the
    // sentence-specific explanation the bubble should show. Full entries live
    // in their own store, so do not copy them into the model-scoped cache.
    return {
      persian: meaning,
      persianNote: hit.word.contextNote ?? mainMeaning?.persianNote ?? null,
      ...(hit.word.lemma ? { lemma: hit.word.lemma } : {}),
      error: null,
      source: 'ai',
    }
  }

  /** Every local source for this exact word + sentence, before asking Gemini. */
  function localPersian(word: string, selection: string): PersianResult | null {
    return (
      readPersianCache(videoKey, selection, sentence, bubbleModel) ??
      cachedFullEntry(word, selection)
    )
  }

  /** One request per model+selection+sentence; successful answers outlive the call. */
  function requestPersian(key: string, word: string, selection: string): Promise<PersianResult> {
    const persistent = localPersian(word, selection)
    if (persistent) return Promise.resolve(persistent)
    const cached = persianCacheRef.current.get(key)
    if (cached) return cached
    const pending = dedupePersianRequest(key, () =>
      onExplainPersian(word, selection, sentence, text),
    )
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
    anchor: Anchor,
    result: PersianResult,
  ): void {
    // A local answer wins over any request still in flight for this bubble.
    requestVersionRef.current += 1
    setBubble({
      word,
      selection,
      persian: result.persian,
      note: result.persianNote,
      lemma: result.lemma ?? null,
      formNote: result.formNote ?? null,
      source: result.source ?? null,
      error: result.error,
      loading: false,
      anchor,
    })
    onBubbleKeyChange(bubbleKey)
  }

  function explainWord(word: string, selection: string, anchor: Anchor): void {
    const version = (requestVersionRef.current += 1)
    const cached = localPersian(word, selection)
    if (cached) {
      showResult(word, selection, anchor, cached)
      return
    }
    setBubble({
      word,
      selection,
      persian: null,
      note: null,
      lemma: null,
      formNote: null,
      source: null,
      error: null,
      loading: true,
      anchor,
    })
    // Opening here replaces any other open bubble (single-bubble rule).
    onBubbleKeyChange(bubbleKey)
    const pending = requestPersian(requestKey(selection), word, selection)
    void pending.then((result) => {
      if (requestVersionRef.current !== version) return
      setBubble((current) =>
        current && current.word === word
          ? {
              word,
              selection,
              persian: result.persian,
              note: result.persianNote,
              lemma: result.lemma ?? null,
              formNote: result.formNote ?? null,
              source: result.source ?? null,
              error: result.error,
              loading: false,
              anchor: current.anchor,
            }
          : current,
      )
    })
  }
  explainWordRef.current = explainWord

  /** Hover/focus prefetch: an answer a later tap reuses, so the bubble opens instantly. */
  function prefetchWord(word: string): void {
    if (tap !== 'persian' && tap !== 'persian_only') return
    // In Persian + queue mode a queued word's next tap removes it and shows no
    // bubble, so prefetching that tap would only waste a request.
    if (tap === 'persian') {
      const surface = word.toLocaleLowerCase('de')
      if (queuedSurfaces.has(surface)) return
    }
    const hit = queuedPersian.find((item) => item.surface.toLowerCase() === word.toLowerCase())
    const fresh = hit && hit.persianSentence === sentence ? hit : null
    // A queued answer only saves the round-trip when the same model produced it.
    if (
      fresh &&
      fresh.persianModel === bubbleModel &&
      (fresh.persianStatus === 'ready' || fresh.persianStatus === 'loading')
    )
      return
    const selection = word
    if (localPersian(word, selection)) return
    const key = requestKey(selection)
    if (persianCacheRef.current.has(key)) return
    requestPersian(key, word, selection)
  }

  function schedulePrefetch(word: string): void {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current)
    hoverTimerRef.current = setTimeout(() => prefetchWord(word), 150)
  }

  function cancelPrefetch(): void {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current)
      hoverTimerRef.current = null
    }
  }

  function tapWord(word: string, event: ReactMouseEvent<HTMLButtonElement>): void {
    // The player treats a click on the picture as play/pause. Tapping a word
    // while a bubble is already open must only replace the bubble; without
    // this the click also reached the stage and resumed the video.
    event.stopPropagation()
    const anchor = anchorFrom(event.currentTarget)
    const selection = word
    const surface = word.toLocaleLowerCase('de')
    const wasQueued = queuedSurfaces.has(surface)
    const queueKey = surface

    if (tap === 'queue') {
      // Same tap toggles: the first adds, the next removes.
      onQueue(word, sentence, text)
      return
    }
    if (tap === 'persian' || tap === 'persian_only') {
      // 'persian' also queues for the full entry; 'persian_only' just shows the
      // bubble. A word that is already queued is removed on tap in both modes,
      // so the highlight behaves like a toggle. A word removed by an earlier
      // tap is added again by the next one, even in instant-only mode where a
      // first tap would not queue anything.
      if (wasQueued) {
        removedByTapRef.current.add(queueKey)
        onQueue(word, sentence, text)
        // In Persian + queue mode the second tap is the undo of the add: close
        // the old bubble and stop there. Only the adding tap should open one.
        if (tap === 'persian') {
          closeBubble()
          return
        }
      } else if (tap === 'persian' || removedByTapRef.current.has(queueKey)) {
        removedByTapRef.current.delete(queueKey)
        onQueue(word, sentence, text)
      }
      const persisted = localPersian(word, selection)
      if (persisted) {
        showResult(word, selection, anchor, persisted)
        return
      }
      const hit = queuedPersian.find((item) => item.surface.toLowerCase() === word.toLowerCase())
      // Cached meanings are sentence-bound: polysemous words must not reuse a
      // translation from a different sentence. They are also model-bound, so a
      // model switch asks the newly selected model instead of opening an old
      // answer.
      const fresh = hit && hit.persianSentence === sentence ? hit : null
      if (fresh?.persianStatus === 'ready' && fresh.persian && fresh.persianModel === bubbleModel) {
        const result: PersianResult = {
          persian: fresh.persian,
          persianNote: fresh.persianNote ?? null,
          ...(fresh.persianLemma ? { lemma: fresh.persianLemma } : {}),
          ...(fresh.persianFormNote ? { formNote: fresh.persianFormNote } : {}),
          error: null,
          source: 'ai',
        }
        showResult(word, selection, anchor, result)
        return
      }
      explainWord(word, selection, anchor)
    }
  }

  function wordButton(token: WordToken) {
    const prefetchable = tap === 'persian' || tap === 'persian_only'
    const surface = token.word.toLocaleLowerCase('de')
    const queued = queuedWords.has(surface)
    const exactQueued = queuedSurfaces.has(surface)
    return (
      <button
        type="button"
        data-queued={queued ? 'true' : undefined}
        title={
          exactQueued
            ? 'In the queue — click to remove'
            : queued
              ? 'Part of a queued phrase — click to add this word'
              : undefined
        }
        className={[
          'select-none rounded px-0.5 font-medium underline underline-offset-4',
          queued
            ? tone === 'video'
              ? 'bg-accent/30 decoration-accent decoration-2 hover:bg-accent/45'
              : 'bg-accent/20 decoration-accent decoration-2 hover:bg-accent/30'
            : tone === 'video'
              ? 'decoration-white/60 decoration-dotted hover:decoration-white hover:decoration-solid'
              : 'decoration-dotted decoration-muted hover:decoration-text hover:decoration-solid',
        ].join(' ')}
        aria-label={
          prefetchable
            ? `Show Persian meaning of ${token.word}`
            : exactQueued
              ? `Remove ${token.word} from the queue`
              : `Queue ${token.word}`
        }
        onClick={(event) => tapWord(token.word, event)}
        onPointerDown={
          prefetchable
            ? (event) => {
                // Touch has no hover, and a quick mouse click can beat the
                // hover timer: start the lookup before the click lands.
                event.stopPropagation()
                if (event.button === 0) prefetchWord(token.word)
              }
            : undefined
        }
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
    <span className="min-w-0" data-subtitle-tone={tone}>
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
          queued={
            queuedSurfaces.has(bubble.word.toLocaleLowerCase('de')) ||
            queuedSurfaces.has(bubble.selection.toLocaleLowerCase('de'))
          }
          onClose={closeBubble}
          onRetry={() => explainWord(bubble.word, bubble.selection, bubble.anchor)}
          onLookup={() => {
            // The full entry follows the recognised unit ("anfangen",
            // "warten auf") when the instant answer found one; an ordinary
            // word keeps the tapped selection.
            onLookup(bubble.lemma?.trim() || bubble.selection, sentence, text)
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
  queued: boolean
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
function PersianBubble({ bubble, tap, queued, onClose, onRetry, onLookup }: PersianBubbleProps) {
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
  }, [bubble.anchor, bubble.loading, bubble.persian, bubble.error])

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
  const target = topLayerTarget()
  if (!target) return null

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
      className="z-[120] rounded-control border border-border bg-surface p-3 text-left text-text shadow-card"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{bubble.word}</span>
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
          {bubble.note && (
            <span dir="rtl" lang="fa" className="fa mt-1 block text-right text-sm text-muted">
              {bubble.note}
            </span>
          )}
          {bubble.lemma &&
            bubble.lemma.toLocaleLowerCase('de') !== bubble.selection.toLocaleLowerCase('de') && (
              <span className="mt-1 block text-xs text-muted">
                Full form: <span className="font-semibold text-text">{bubble.lemma}</span>
              </span>
            )}
          {bubble.formNote && (
            <span dir="rtl" lang="fa" className="fa mt-1 block text-right text-xs text-muted">
              {bubble.formNote}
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
        <span className="mt-1 block text-xs text-muted">
          {queued ? 'Queued for the full entry.' : 'Removed from the queue.'}
        </span>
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
