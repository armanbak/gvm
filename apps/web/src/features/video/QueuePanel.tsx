import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CaretDown, CaretRight, Checks, ListPlus, Sparkle, X } from '@phosphor-icons/react'
import { aiWordToWord, normalizeGermanLemma, type AiWord } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { Toast } from '../../components/ui/Toast'
import { AiDialog } from '../ai/AiDialog'
import { AiLoadingSkeleton } from '../ai/AiLoadingSkeleton'
import { AiResults } from '../ai/AiResults'
import { runBatches, type BatchFailure, type InvalidReport } from '../ai/batchFetch'
import { BatchProblems } from '../ai/BatchProblems'
import { contextNoteFor } from '../ai/contextMeaning'
import { splitByLemma } from '../ai/lemmaDuplicates'
import {
  useCreateWordMutation,
  useGenerateWordsMutation,
  useLazyListExistingWordsQuery,
} from '../api/apiSlice'
import { beginInteractiveAi, endInteractiveAi } from './aiActivity'
import { persianErrorMessage } from './persian'
import {
  linkCachedResults,
  loadCachedResults,
  loadDismissedIds,
  persistCachedResults,
  persistDismissedIds,
  removeCachedResults,
} from './queueResults'
import {
  clearQueue,
  clearVideoQueue,
  dequeue,
  queueForVideo,
  queueUnit,
  type QueueItem,
} from './queueSlice'
import { useVideoSection } from './useVideoSection'

interface LookedUp {
  item: QueueItem
  word: AiWord
}

interface LookupFailure {
  item: QueueItem
  message: string
}

/** Long lists go out in small batches: one big request almost always comes back broken. */
function clampBatchSize(value: unknown): number {
  const size = typeof value === 'number' ? Math.round(value) : Number.NaN
  if (!Number.isFinite(size)) return 5
  return Math.min(5, Math.max(1, size))
}

function duplicateCountLabel(count: number): string {
  return count === 1 ? '1 duplicate lemma' : `${count} duplicate lemmas`
}

/**
 * Matches one batched `generate` answer back to the queue items that asked
 * for it. Exact normalized-lemma matches win (including the `sich ` both-ways
 * tolerance); leftovers pair up in queue order, so a model that returns the
 * separable infinitive (`fange` → `anfangen`) still matches its item. Batch
 * errors become per-item reasons; validation rejects keep their item for the
 * one-by-one retry.
 */
function matchLookup(
  target: QueueItem[],
  found: AiWord[],
  missedWords: string[],
  batchFailures: BatchFailure[],
  invalid: InvalidReport[],
): { looked: LookedUp[]; missed: LookupFailure[]; invalidItems: QueueItem[] } {
  const buckets = new Map<string, QueueItem[]>()
  for (const item of target) {
    // New rows store the instant answer's recognised form; older rows may
    // carry a tap-time infinitive. Index every spelling we know so a model
    // that returns the bare noun/verb still pairs with its queue item.
    const recognized = item.persianLemma ?? item.infinitive ?? null
    const keys = new Set<string>()
    for (const value of [item.surface, item.infinitive, item.persianLemma]) {
      if (value?.trim()) keys.add(normalizeGermanLemma(value))
    }
    if (recognized?.trim()) {
      const first = recognized.trim().split(/\s+/)[0]
      if (first) keys.add(normalizeGermanLemma(first))
    }
    for (const key of keys) {
      const bucket = buckets.get(key) ?? []
      bucket.push(item)
      buckets.set(key, bucket)
    }
  }
  const consumed = new Set<string>()
  const takeFrom = (bucket: QueueItem[] | undefined): QueueItem | null => {
    while (bucket && bucket.length > 0) {
      const item = bucket.shift()!
      if (!consumed.has(item.id)) {
        consumed.add(item.id)
        return item
      }
    }
    return null
  }
  const takeForLemma = (lemma: string): QueueItem | null => {
    const key = normalizeGermanLemma(lemma)
    const direct = takeFrom(buckets.get(key))
    if (direct) return direct
    const alt = key.startsWith('sich ') ? key.slice(5) : `sich ${key}`
    return takeFrom(buckets.get(alt))
  }
  const rest = (): QueueItem[] => target.filter((item) => !consumed.has(item.id))

  const looked: LookedUp[] = []
  const leftovers: AiWord[] = []
  for (const word of found) {
    const item = takeForLemma(word.lemma)
    if (item) looked.push({ item, word })
    else leftovers.push(word)
  }
  for (const word of leftovers) {
    const item = rest()[0]
    if (!item) break
    consumed.add(item.id)
    looked.push({ item, word })
  }

  const errorByWord = new Map<string, unknown>()
  for (const failure of batchFailures) {
    for (const word of failure.words) errorByWord.set(normalizeGermanLemma(word), failure.error)
  }
  const missed: LookupFailure[] = []
  for (const surface of missedWords) {
    const item = takeForLemma(surface) ?? rest()[0]
    if (!item) continue
    consumed.add(item.id)
    const error = errorByWord.get(normalizeGermanLemma(surface))
    missed.push({
      item,
      message:
        error !== undefined ? persianErrorMessage(error) : 'Nothing came back for this word.',
    })
  }

  const invalidItems: QueueItem[] = []
  for (const report of invalid) {
    const item = (report.lemma ? takeForLemma(report.lemma) : null) ?? rest()[0]
    if (!item) continue
    consumed.add(item.id)
    invalidItems.push(item)
  }
  return { looked, missed, invalidItems }
}

/**
 * The lookup queue: words tapped in subtitles wait here until they are
 * explained one by one or all at once, then saved into the library.
 */
interface QueuePanelProps {
  /**
   * Current video bucket. Production always passes it so each video has its own
   * queue and cached meanings; omitting it keeps the legacy global behaviour
   * used by older tests.
   */
  videoKey?: string | null
}

export function QueuePanel({ videoKey }: QueuePanelProps = {}) {
  const dispatch = useAppDispatch()
  const allQueue = useAppSelector((state) => state.videoQueue)
  const queue = useMemo(
    () => (videoKey ? queueForVideo(allQueue, videoKey) : allQueue),
    [allQueue, videoKey],
  )
  const queueLimit = useAppSelector((state) => state.settings.queueLimit)
  const autoFetchMeanings = useAppSelector((state) => state.settings.autoFetchMeanings)
  const autoFetchBatchSize = useAppSelector((state) => state.settings.autoFetchBatchSize)
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const batchSizeSetting = clampBatchSize(useAppSelector((state) => state.settings.aiBatchSize))
  const [generate] = useGenerateWordsMutation()
  const [createWord] = useCreateWordMutation()
  const [fetchExistingWords] = useLazyListExistingWordsQuery()
  const { resolveVideoSection } = useVideoSection()
  const [single, setSingle] = useState<{
    item: QueueItem
    sectionIds: string[]
    sectionName?: string
  } | null>(null)
  const [results, setResults] = useState<LookedUp[]>(() =>
    linkCachedResults(loadCachedResults(videoKey ?? undefined), queue),
  )
  const [failures, setFailures] = useState<LookupFailure[]>([])
  const [invalid, setInvalid] = useState<InvalidReport[]>([])
  const [invalidItems, setInvalidItems] = useState<QueueItem[]>([])
  const [notices, setNotices] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [queueOpen, setQueueOpen] = useState(true)
  const [meaningsOpen, setMeaningsOpen] = useState(true)
  // Bumped after an auto-fetch run so the effect can pick up the next batch.
  const [autoTick, setAutoTick] = useState(0)
  const [progress, setProgress] = useState<{
    done: number
    total: number
    wait: number | null
  } | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  /**
   * Queue ids whose fetched meaning the user cleared on purpose. They stay
   * queued for a later manual retry, but the auto-fetch skips them — without
   * this, clearing a meaning would refetch it as soon as the batch refills.
   */
  const [dismissed, setDismissed] = useState<Set<string>>(() =>
    loadDismissedIds(videoKey ?? undefined),
  )
  // Guards the auto-fetch effect against double-firing before `busy` flips.
  const autoFetchingRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)

  // Abort a running lookup when the panel unmounts (e.g. leaving Watch).
  useEffect(() => () => abortRef.current?.abort(), [])

  // Mirror fetched meanings to localStorage, pruned to queued ids so removing
  // a word (or clearing the queue) drops its cached meaning too.
  useEffect(() => {
    persistCachedResults(linkCachedResults(results, queue), videoKey ?? undefined)
  }, [results, queue, videoKey])

  // Dropping a queued word drops everything fetched for it: meanings, misses
  // and validation rejects. The reports reference batch positions of the run
  // they came from, so once an item is gone the whole invalid box is cleared.
  useEffect(() => {
    const ids = new Set(queue.map((item) => item.id))
    setResults((previous) => {
      const next = previous.filter((entry) => ids.has(entry.item.id))
      return next.length === previous.length ? previous : next
    })
    setFailures((previous) => {
      const next = previous.filter((failure) => ids.has(failure.item.id))
      return next.length === previous.length ? previous : next
    })
    const remaining = invalidItems.filter((item) => ids.has(item.id))
    if (remaining.length !== invalidItems.length) {
      setInvalidItems(remaining)
      setInvalid([])
    }
    // Cleared ids of removed words carry no meaning anymore: forget them so
    // a re-queued word with a fresh id is never confused with an old one.
    setDismissed((previous) => {
      const next = new Set([...previous].filter((id) => ids.has(id)))
      if (next.size === previous.size) return previous
      persistDismissedIds(next, videoKey ?? undefined)
      return next
    })
  }, [queue, invalidItems, videoKey])

  function selectionFor(item: QueueItem): string {
    // Look up the unit the instant answer recognised. Queue-only mode and a
    // failed/unavailable model leave this empty, so the clicked surface wins.
    return queueUnit(item)
  }

  /**
   * The tapped word when the row stands for a recognised phrase or infinitive.
   * The queue shows that unit as the entry; the surface is only its origin.
   */
  function tappedLabelFor(item: QueueItem): string | null {
    const unit = queueUnit(item)
    if (unit.toLocaleLowerCase('de') === item.surface.trim().toLocaleLowerCase('de')) return null
    if (item.infinitive && item.particle) return `${item.surface} … ${item.particle}`
    return item.surface
  }

  /** Remember cleared ids so the auto-fetch does not immediately re-add them. */
  function markDismissed(ids: string[]): void {
    if (ids.length === 0) return
    setDismissed((previous) => {
      const next = new Set(previous)
      for (const id of ids) next.add(id)
      persistDismissedIds(next, videoKey ?? undefined)
      return next
    })
  }

  /** Drops one fetched meaning; the word stays queued for a manual retry. */
  function dismissResult(id: string): void {
    setResults((previous) => previous.filter((entry) => entry.item.id !== id))
    markDismissed([id])
  }

  /** Drops every fetched meaning; queued words stay for a manual retry. */
  function clearResults(): void {
    setResults((previous) => {
      markDismissed(previous.map((entry) => entry.item.id))
      return []
    })
  }

  /** Drops one miss so it no longer blocks the queue; manual retry still works. */
  function dismissFailure(id: string): void {
    setFailures((previous) => previous.filter((failure) => failure.item.id !== id))
    markDismissed([id])
  }

  /** Drops every miss at once. */
  function clearFailures(): void {
    setFailures((previous) => {
      markDismissed(previous.map((failure) => failure.item.id))
      return []
    })
  }

  async function explain(item: QueueItem): Promise<void> {
    const dest = await resolveVideoSection({
      groupId: item.groupId,
      categoryId: item.categoryId,
      title: item.videoTitle ?? 'Video words',
    })
    setSingle({
      item,
      sectionIds: dest ? [dest.sectionId] : [],
      sectionName: dest?.sectionName,
    })
  }

  /**
   * Looks every given word up in small `generate` batches — the same runner
   * bulk import uses: one shared key offset per run (separate key per batch),
   * visible rate-limit backoffs, per-word context sentences so every entry
   * keeps its cue's sense, and the Settings AI model. Answers are matched
   * back to queue items; one bad word no longer aborts the run.
   */
  const lookUpItems = useCallback(
    async (
      items: QueueItem[],
      auto = false,
      batchSize: number = batchSizeSetting,
    ): Promise<{ found: number; missed: number }> => {
      if (busy || items.length === 0) return { found: 0, missed: 0 }
      // An explicit lookup owns these words again: cleared ids retry for real.
      const retried = new Set(items.map((item) => item.id))
      setDismissed((previous) => {
        if ([...retried].every((id) => !previous.has(id))) return previous
        const next = new Set([...previous].filter((id) => !retried.has(id)))
        persistDismissedIds(next, videoKey ?? undefined)
        return next
      })
      setBusy(true)
      setStatus(null)
      const controller = new AbortController()
      abortRef.current = controller
      // Full-entry queue lookups are interactive too: prefetch must not
      // compete with them for Gemini keys.
      beginInteractiveAi()
      try {
        const outcome = await runBatches({
          queue: items.map((item) => selectionFor(item)),
          batchSize,
          model: defaultModel,
          send: (request) => generate(request).unwrap(),
          makeRequest: (batch, index, batchCount, keyOffset, model) => ({
            task: 'generate',
            model,
            words: batch,
            contexts: batch.map(
              (_, position) => items[index * batchSize + position]?.sentence ?? '',
            ),
            cues: batch.map((_, position) => {
              const item = items[index * batchSize + position]
              return item?.cue?.trim() || item?.sentence || ''
            }),
            batchIndex: index,
            batchCount,
            keyOffset,
            // Always recognise separable verbs, fixed prepositions and
            // phrases for the full entry; the instant answer supplied the
            // recognised unit when one exists.
            formHints: true,
          }),
          onProgress: (done, total, waitSeconds) => {
            if (controller.signal.aborted) return
            setProgress({ done, total, wait: waitSeconds })
          },
          isAborted: () => controller.signal.aborted,
        })
        if (controller.signal.aborted) {
          setStatus('Lookup stopped.')
          return { found: 0, missed: 0 }
        }
        const matched = matchLookup(
          items,
          outcome.found,
          outcome.missed,
          outcome.failures,
          outcome.invalid,
        )
        setResults((previous) => {
          const seen = new Set(previous.map((entry) => entry.item.id))
          return [...previous, ...matched.looked.filter((entry) => !seen.has(entry.item.id))]
        })
        setFailures((previous) => {
          const words = new Set(items.map((item) => item.surface.toLowerCase()))
          return [
            ...previous.filter((entry) => !words.has(entry.item.surface.toLowerCase())),
            ...matched.missed,
          ]
        })
        setInvalid(outcome.invalid)
        setInvalidItems(matched.invalidItems)
        setNotices(outcome.notices)
        const foundCount = matched.looked.length
        const missedCount = matched.missed.length
        if (foundCount === 0 && missedCount > 0) {
          setStatus('Nothing came back. Check the reasons below and retry.')
        } else if (missedCount > 0) {
          setStatus(`Looked up ${foundCount} of ${items.length} — the rest are listed below.`)
        } else if (auto && foundCount > 0) {
          setStatus(
            `Fetched ${foundCount === 1 ? '1 word' : `${foundCount} words`} automatically — review below.`,
          )
        }
        return { found: foundCount, missed: missedCount }
      } finally {
        endInteractiveAi()
        if (abortRef.current === controller) abortRef.current = null
        setBusy(false)
        setProgress(null)
      }
    },
    [busy, generate, batchSizeSetting, defaultModel, videoKey],
  )

  /**
   * Automatic full-entry fetch (when enabled in settings): once N queued words
   * have no entry yet, their complete meanings are fetched into the results
   * below without a tap. Already fetched, failed (manual retry owns those) and
   * removed words are skipped, so batches never repeat and never loop.
   */
  useEffect(() => {
    if (!autoFetchMeanings || busy || autoFetchingRef.current) return
    const seen = new Set([
      ...results.map((entry) => entry.item.id),
      ...failures.map((failure) => failure.item.id),
      // Validation rejects wait for the manual one-by-one retry, like failures.
      ...invalidItems.map((item) => item.id),
      // Manually cleared meanings stay cleared until an explicit retry.
      ...dismissed,
    ])
    // Wait for an in-flight instant answer: its recognised form decides
    // whether this lookup uses "anfangen" or the clicked "fange". Failed
    // answers fall through with the clicked word.
    const pending = queue.filter((item) => !seen.has(item.id) && item.persianStatus !== 'loading')
    if (pending.length < autoFetchBatchSize) return
    autoFetchingRef.current = true
    void lookUpItems(pending.slice(0, autoFetchBatchSize), true).finally(() => {
      autoFetchingRef.current = false
      // The state update may have rendered before this flag cleared; nudge the
      // effect once more so a second leftover batch is not stranded.
      setAutoTick((tick) => tick + 1)
    })
  }, [
    autoFetchMeanings,
    busy,
    queue,
    results,
    failures,
    invalidItems,
    dismissed,
    autoFetchBatchSize,
    lookUpItems,
    autoTick,
  ])

  async function lookUpAll(): Promise<void> {
    await lookUpItems(queue)
  }

  async function retryFailures(): Promise<void> {
    await lookUpItems(failures.map((failure) => failure.item))
  }

  /** Tricky entries get the model's full attention: one word per request. */
  async function retryInvalid(): Promise<void> {
    await lookUpItems(invalidItems, false, 1)
  }

  async function saveAll(): Promise<void> {
    if (busy || results.length === 0) return
    setBusy(true)
    try {
      // One word per lemma: the same word seen in two sentences (or an
      // inflected form of it) must not enter the library twice. The library
      // check is best-effort; a failed request only loses that comparison,
      // while duplicates inside this batch are always filtered out.
      let existingLemmas: string[] = []
      try {
        // Force a fresh read: a word saved moments ago must not look new again.
        const existing = await fetchExistingWords(undefined, true).unwrap()
        existingLemmas = (existing.words ?? []).map((entry) => entry.lemma)
      } catch {
        /* offline or endpoint unavailable: still de-duplicate within the batch */
      }
      const { unique: toSave, duplicates } = splitByLemma(
        results,
        (entry) => entry.word.lemma,
        existingLemmas,
      )

      // One section per video shelf: every word files under its video's name.
      const shelves = new Map<
        string,
        { groupId: string | null; categoryId: string | null; title: string; sectionIds: string[] }
      >()
      for (const { item } of toSave) {
        const key = `${item.groupId}||${item.categoryId}||${item.videoTitle}`
        if (!shelves.has(key)) {
          shelves.set(key, {
            groupId: item.groupId,
            categoryId: item.categoryId,
            title: item.videoTitle ?? 'Video words',
            sectionIds: [],
          })
        }
      }
      for (const shelf of shelves.values()) {
        const dest = await resolveVideoSection(shelf)
        if (dest) shelf.sectionIds = [dest.sectionId]
      }
      let saved = 0
      for (const { item, word } of toSave) {
        const shelf = shelves.get(`${item.groupId}||${item.categoryId}||${item.videoTitle}`)
        await createWord({
          word: aiWordToWord(word, contextNoteFor(word, item.sentence, item.cue)),
          sectionIds: shelf?.sectionIds ?? [],
        }).unwrap()
        dispatch(dequeue(item.id))
        saved += 1
      }
      for (const { item } of duplicates) dispatch(dequeue(item.id))
      setResults([])
      const handledIds = new Set(results.map(({ item }) => item.id))
      // Saved and intentionally skipped meanings must not come back on refresh.
      removeCachedResults(handledIds, videoKey ?? undefined)
      setFailures((previous) => previous.filter((failure) => !handledIds.has(failure.item.id)))
      const skipped = duplicates.length
      if (saved === 0) {
        setStatus(`Skipped ${duplicateCountLabel(skipped)}.`)
      } else if (skipped > 0) {
        setStatus(
          `Saved ${saved} ${saved === 1 ? 'word' : 'words'}; skipped ${duplicateCountLabel(skipped)}.`,
        )
      } else {
        setStatus(saved === 1 ? 'Saved 1 word.' : `Saved ${saved} words.`)
      }
    } catch {
      setStatus('Some words could not be saved. Try again.')
    } finally {
      setBusy(false)
    }
  }

  if (queue.length === 0 && results.length === 0) {
    // Keep the result toast alive after the last word leaves the panel; the
    // Save button disappears, but the user still needs to hear what happened.
    return <Toast message={status} onExpire={() => setStatus(null)} />
  }

  return (
    <section className="card mt-4" aria-label="Lookup queue">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <ListPlus size={20} weight="bold" />
          Queue
          <span className="muted-label">
            {queue.length}/{queueLimit}
          </span>
        </h2>
        <div className="flex items-center gap-1">
          {queue.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost min-h-9 px-2 text-sm"
              onClick={() => dispatch(videoKey ? clearVideoQueue(videoKey) : clearQueue())}
            >
              Clear
            </button>
          )}
          <button
            type="button"
            className="icon-btn h-9 w-9"
            aria-label={queueOpen ? 'Collapse queue' : 'Expand queue'}
            aria-expanded={queueOpen}
            onClick={() => setQueueOpen((open) => !open)}
          >
            {queueOpen ? <CaretDown size={18} /> : <CaretRight size={18} />}
          </button>
        </div>
      </div>

      {queueOpen && (
        <>
          {queue.length >= queueLimit && (
            <p className="mt-2 text-sm text-muted">
              Queue is full — clear it or raise the limit in Settings → Video.
            </p>
          )}

          {queue.length > 0 && (
            <ul className="mt-3 space-y-2">
              {queue.map((item) => {
                const unit = queueUnit(item)
                return (
                  <li
                    key={item.id}
                    className="min-w-0 rounded-control border border-border bg-surface-2 px-3 py-2"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{unit}</span>
                        {(() => {
                          const label = tappedLabelFor(item)
                          if (!label) return null
                          return (
                            <span className="block truncate text-sm text-muted" title={label}>
                              {label}
                            </span>
                          )
                        })()}
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost min-h-9 shrink-0 gap-1 px-2 text-sm"
                        disabled={busy}
                        onClick={() => void explain(item)}
                      >
                        <Sparkle size={16} weight="bold" />
                        Explain
                      </button>
                      <button
                        type="button"
                        className="icon-btn h-9 w-9 shrink-0"
                        aria-label={`Remove ${unit} from the queue`}
                        onClick={() => dispatch(dequeue(item.id))}
                      >
                        <X size={18} />
                      </button>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}

          {queue.length > 0 && (
            <button
              type="button"
              className="btn btn-primary mt-3 w-full"
              disabled={busy}
              onClick={() => void lookUpAll()}
            >
              {busy ? 'Looking up…' : `Look up all ${queue.length}`}
            </button>
          )}

          {progress && (
            <>
              <AiLoadingSkeleton
                done={progress.done}
                total={progress.total}
                waitSeconds={progress.wait}
              />
              <button
                type="button"
                className="btn btn-outline mt-3 w-full"
                onClick={() => abortRef.current?.abort()}
              >
                Cancel
              </button>
            </>
          )}

          {invalid.length > 0 && progress === null && (
            <div className="mt-3 rounded-control border border-border bg-surface-2 p-3">
              <p className="text-base">
                {invalid.length} {invalid.length === 1 ? 'entry' : 'entries'} failed validation.
              </p>
              <p className="mt-1 text-sm text-muted">
                Tricky words do better alone — each is resent on its own.
              </p>
              <button
                type="button"
                className="btn btn-soft mt-2 w-full"
                disabled={busy}
                onClick={() => void retryInvalid()}
              >
                Retry invalid one by one
              </button>
            </div>
          )}

          {progress === null && <BatchProblems failures={[]} invalid={invalid} notices={notices} />}
        </>
      )}

      {results.length > 0 && (
        <div className="mt-4 border-t border-border pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-md font-bold">
              {results.length === 1 ? '1 meaning' : `${results.length} meanings`}
            </h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="btn btn-ghost min-h-9 px-2 text-sm"
                onClick={clearResults}
              >
                Clear meanings
              </button>
              <button
                type="button"
                className="icon-btn h-9 w-9"
                aria-label={meaningsOpen ? 'Collapse meanings' : 'Expand meanings'}
                aria-expanded={meaningsOpen}
                onClick={() => setMeaningsOpen((open) => !open)}
              >
                {meaningsOpen ? <CaretDown size={18} /> : <CaretRight size={18} />}
              </button>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary mt-3 w-full"
            disabled={busy}
            onClick={() => void saveAll()}
          >
            <Checks size={18} weight="bold" />
            {busy ? 'Saving…' : `Save ${results.length} ${results.length === 1 ? 'word' : 'words'}`}
          </button>
          {meaningsOpen && (
            <div className="mt-3">
              <AiResults
                words={results.map((r) => r.word)}
                selectable={false}
                selected={0}
                onSelect={() => {}}
                onRemove={(index) => {
                  const entry = results[index]
                  if (entry) dismissResult(entry.item.id)
                }}
                removeLabel={(word) => `Discard meaning for ${word.lemma}`}
                contextFor={(_word, index) => {
                  const item = results[index]?.item
                  return item?.cue ?? item?.sentence ?? null
                }}
              />
            </div>
          )}
        </div>
      )}

      {failures.length > 0 && (
        <div className="mt-4 border-t border-border pt-4" aria-label="Failed lookups">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-md font-bold">
              {failures.length === 1 ? '1 word missed' : `${failures.length} words missed`}
            </h3>
            <button
              type="button"
              className="btn btn-ghost min-h-9 px-2 text-sm"
              onClick={clearFailures}
            >
              Clear misses
            </button>
          </div>
          <ul className="mt-2 space-y-2">
            {failures.map((failure) => {
              const unit = queueUnit(failure.item)
              return (
                <li
                  key={failure.item.id}
                  className="rounded-control border border-border px-3 py-2 text-sm"
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-semibold">{unit}</span>
                    <button
                      type="button"
                      className="icon-btn h-9 w-9 shrink-0"
                      aria-label={`Discard miss for ${unit}`}
                      onClick={() => dismissFailure(failure.item.id)}
                    >
                      <X size={18} />
                    </button>
                  </span>
                  <span className="mt-0.5 block text-muted">{failure.message}</span>
                </li>
              )
            })}
          </ul>
          <button
            type="button"
            className="btn btn-outline mt-3 w-full"
            disabled={busy}
            onClick={() => void retryFailures()}
          >
            {busy ? 'Retrying…' : `Retry ${failures.length === 1 ? 'it' : 'them'}`}
          </button>
        </div>
      )}

      {single && (
        <AiDialog
          open
          onOpenChange={(open) => {
            if (!open) setSingle(null)
          }}
          mode="save"
          task="meaning_for_selection"
          initial={selectionFor(single.item)}
          context={single.item.sentence}
          cue={single.item.cue ?? undefined}
          sectionIds={single.sectionIds}
          sectionName={single.sectionName}
          saveLabel="Save to library"
          dedupeLemmas
          onDuplicatesSkipped={(lemmas) =>
            setStatus(
              lemmas.length === 1
                ? `“${lemmas[0]}” is already in your library — skipped.`
                : `${lemmas.length} words were already in your library — skipped.`,
            )
          }
          onSaved={() => {
            dispatch(dequeue(single.item.id))
            setSingle(null)
          }}
        />
      )}

      <Toast message={status} onExpire={() => setStatus(null)} />
    </section>
  )
}
