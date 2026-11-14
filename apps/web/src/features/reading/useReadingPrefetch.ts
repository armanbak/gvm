import { useEffect, useRef, useState } from 'react'
import { useAppSelector } from '../../app/hooks'
import { detailsFor, statusOf } from '../account/apiError'
import { useGeneratePersianBatchMutation } from '../api/apiSlice'
import { prefetchMayRun } from '../video/aiActivity'
import { nextPrefetchSlot } from '../video/prefetchSlot'
import { readPersianBatch } from '../video/persianBatch'
import { readPersianCache, writePersianCacheMany } from '../video/persianCache'
import { writePersianLevels } from '../video/persianLevels'
import { planReadingWords, type ReadingCandidate } from './readingPrefetch'

/** Keep each Gemini answer small enough to stay fast and easy to validate. */
const BATCH_SIZE = 8
/** Parallel prefetch batches. More would fan out across keys without helping. */
const MAX_IN_FLIGHT_BATCHES = 2
/** Back off after a failed batch; rate limits carry their own wait. */
const ERROR_COOLDOWN_MS = 20_000
const OFFLINE_COOLDOWN_MS = 60_000

interface ReadingPrefetchOptions {
  /** Passage text, or null while no text is open. */
  text: string | null
  /** Stable cache bucket for this passage. */
  readingKey: string | null
  /** Token index the reader has reached; words before it are not warmed. */
  frontier: number
}

/**
 * Warms the words just ahead of the reading position through the same
 * sentence-keyed Persian cache Watch uses. Runs only when the setting is on,
 * backs off whenever an interactive lookup is waiting, and continues with the
 * next chunk after each batch settles.
 */
export function useReadingPrefetch({ text, readingKey, frontier }: ReadingPrefetchOptions): void {
  const enabled = useAppSelector((state) => state.settings.readingPrefetch)
  const minLevel = useAppSelector((state) => state.settings.readingPrefetchMinLevel)
  const aheadWords = useAppSelector((state) => state.settings.readingPrefetchAheadWords)
  const model = useAppSelector((state) => state.settings.bubbleModel)
  const [generateBatch] = useGeneratePersianBatchMutation()
  const inFlightRef = useRef(new Set<string>())
  const batchesInFlightRef = useRef(0)
  const cooldownUntilRef = useRef(0)
  // A completed batch nudges the effect so the rest of the window is planned.
  const [tick, setTick] = useState(0)

  // A new passage starts with a fresh window and no lingering cooldown.
  useEffect(() => {
    cooldownUntilRef.current = 0
  }, [readingKey])

  useEffect(() => {
    if (!enabled || !text || !readingKey) return
    const now = Date.now()
    if (now < cooldownUntilRef.current) {
      const timer = setTimeout(() => setTick((value) => value + 1), cooldownUntilRef.current - now)
      return () => clearTimeout(timer)
    }
    // An interactive tap gets the next second to itself; then prefetch resumes
    // instead of staying paused until the next tap.
    if (!prefetchMayRun(now)) {
      const timer = setTimeout(() => setTick((value) => value + 1), 1_000)
      return () => clearTimeout(timer)
    }
    if (batchesInFlightRef.current >= MAX_IN_FLIGHT_BATCHES) return

    const candidates = planReadingWords({
      text,
      from: frontier,
      aheadWords,
      minLevel,
      include: (candidate) => {
        if (inFlightRef.current.has(candidate.key)) return false
        return !readPersianCache(readingKey, candidate.selection, candidate.sentence, model)
      },
    })
    if (candidates.length === 0) return

    const batches: ReadingCandidate[][] = []
    for (let index = 0; index < candidates.length; index += BATCH_SIZE) {
      batches.push(candidates.slice(index, index + BATCH_SIZE))
    }

    async function runBatch(batch: ReadingCandidate[]): Promise<void> {
      batchesInFlightRef.current += 1
      for (const candidate of batch) inFlightRef.current.add(candidate.key)
      try {
        const response = await generateBatch({
          words: batch.map((candidate) => candidate.selection),
          contexts: batch.map((candidate) => candidate.sentence),
          cues: batch.map((candidate) => candidate.cue),
          model,
          batchIndex: nextPrefetchSlot(),
        }).unwrap()

        const items = response.items ?? []
        if (items.length === 0) {
          cooldownUntilRef.current = Date.now() + ERROR_COOLDOWN_MS
          return
        }
        const { levels, accepted } = readPersianBatch(batch, items, minLevel)
        if (levels.length > 0) writePersianLevels(levels)
        if (accepted.length > 0) {
          writePersianCacheMany(
            readingKey,
            accepted.map(({ candidate, persian, persianNote }) => ({
              selection: candidate.selection,
              sentence: candidate.sentence,
              result: { persian, persianNote, error: null, source: 'ai' },
              model,
            })),
          )
        }
      } catch (error) {
        const details = detailsFor(error, '')
        const retryAfter = details.retryAfterSeconds
        if (details.code === 'rate_limited' && typeof retryAfter === 'number') {
          cooldownUntilRef.current = Date.now() + Math.max(30_000, retryAfter * 1000)
        } else if (statusOf(error) === 'FETCH_ERROR') {
          cooldownUntilRef.current = Date.now() + OFFLINE_COOLDOWN_MS
        } else {
          cooldownUntilRef.current = Date.now() + ERROR_COOLDOWN_MS
        }
      } finally {
        for (const candidate of batch) inFlightRef.current.delete(candidate.key)
        batchesInFlightRef.current = Math.max(0, batchesInFlightRef.current - 1)
        // Ask the effect to continue with any chunks still waiting.
        setTick((value) => value + 1)
      }
    }

    const room = Math.max(0, MAX_IN_FLIGHT_BATCHES - batchesInFlightRef.current)
    if (room === 0) return
    void Promise.all(batches.slice(0, room).map(runBatch))
  }, [aheadWords, enabled, frontier, generateBatch, minLevel, model, readingKey, text, tick])
}
