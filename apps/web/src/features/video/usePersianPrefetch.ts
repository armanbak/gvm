import { useEffect, useRef } from 'react'
import type { CaptionCue, SubtitleTap } from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { detailsFor, statusOf } from '../account/apiError'
import { useGeneratePersianBatchMutation } from '../api/apiSlice'
import { prefetchMayRun } from './aiActivity'
import { readPersianBatch } from './persianBatch'
import { persianCacheKey, readPersianCache, writePersianCacheMany } from './persianCache'
import { readPersianLevel, writePersianLevels } from './persianLevels'
import { nextPrefetchSlot } from './prefetchSlot'
import { planPrefetchWords, type PrefetchCandidate } from './prefetchPlan'
import { queueForVideo } from './queueSlice'

/** Keep each Gemini answer small enough to stay fast and easy to validate. */
const BATCH_SIZE = 8
/** One planner run warms at most this many words; later ticks continue. */
const MAX_WORDS_PER_RUN = 24
/**
 * Prefetch is speculative: one batch at a time, and not on every clock tick.
 * The instant bubble uses the same model and key ring, so warming must leave
 * most of the per-minute quota for the reader's next tap.
 */
const RUN_INTERVAL_MS = 10_000
/** One in-flight batch; a second can wait for the next tick. */
const MAX_IN_FLIGHT_BATCHES = 1
/** Back off after a failed batch; rate limits carry their own wait. */
const ERROR_COOLDOWN_MS = 20_000
/** A quota signal means the whole model needs room, not just one batch. */
const QUOTA_COOLDOWN_MS = 60_000
const OFFLINE_COOLDOWN_MS = 60_000

interface PersianPrefetchOptions {
  cues: CaptionCue[] | null
  /** Current playback position in seconds. */
  time: number
  tap: SubtitleTap
  videoKey: string | null
  /** Prefetch only while the video advances; a paused reader taps directly. */
  playing: boolean
}

/**
 * Warms upcoming subtitle words through the existing sentence-keyed Persian
 * cache. Runs only for instant Persian tap modes, only while playing, and
 * backs off whenever an interactive lookup is waiting.
 */
export function usePersianPrefetch({
  cues,
  time,
  tap,
  videoKey,
  playing,
}: PersianPrefetchOptions): void {
  const enabled = useAppSelector((state) => state.settings.prefetchPersian)
  const minLevel = useAppSelector((state) => state.settings.prefetchMinLevel)
  const lookaheadMinutes = useAppSelector((state) => state.settings.prefetchLookaheadMinutes)
  const model = useAppSelector((state) => state.settings.bubbleModel)
  const formHints = useAppSelector((state) => state.settings.formHints)
  const queue = useAppSelector((state) => state.videoQueue)
  const [generateBatch] = useGeneratePersianBatchMutation()
  const inFlightRef = useRef(new Set<string>())
  const batchesInFlightRef = useRef(0)
  const lastRunRef = useRef(0)
  const cooldownUntilRef = useRef(0)

  // A new video starts with a fresh window even if the clock barely moved.
  useEffect(() => {
    lastRunRef.current = 0
    cooldownUntilRef.current = 0
  }, [videoKey])

  useEffect(() => {
    if (!enabled || tap === 'queue' || !cues || !videoKey || !playing) return
    const now = Date.now()
    if (now < cooldownUntilRef.current) return
    if (now - lastRunRef.current < RUN_INTERVAL_MS) return
    if (!prefetchMayRun(now)) return
    // A slow model must not let every tick pile another batch onto the wire.
    if (batchesInFlightRef.current >= MAX_IN_FLIGHT_BATCHES) return
    lastRunRef.current = now

    const queued = new Set<string>()
    for (const item of queueForVideo(queue, videoKey)) {
      // Prefetch for the selected model and answer shape only: an answer
      // generated before a model or form-hints switch must not suppress it.
      if (item.persianModel !== model) continue
      if ((item.persianFormHints === true) !== formHints) continue
      const reusable =
        item.persianStatus === 'ready' ||
        item.persianStatus === 'loading' ||
        (typeof item.persian === 'string' && item.persianSentence === item.sentence)
      if (!reusable) continue
      const selection = item.infinitive ?? item.surface
      queued.add(persianCacheKey(selection, item.sentence))
    }

    const candidates = planPrefetchWords({
      cues,
      time,
      lookaheadMinutes,
      minLevel,
      maxWords: MAX_WORDS_PER_RUN,
      levelOf: readPersianLevel,
      include: (candidate) => {
        if (inFlightRef.current.has(candidate.key)) return false
        if (
          readPersianCache(videoKey, candidate.selection, candidate.sentence, model, formHints)
        )
          return false
        return !queued.has(candidate.key)
      },
    })
    if (candidates.length === 0) return

    const batches: PrefetchCandidate[][] = []
    for (let index = 0; index < candidates.length; index += BATCH_SIZE) {
      batches.push(candidates.slice(index, index + BATCH_SIZE))
    }

    async function runBatch(batch: PrefetchCandidate[]): Promise<void> {
      batchesInFlightRef.current += 1
      for (const candidate of batch) inFlightRef.current.add(candidate.key)
      try {
        const response = await generateBatch({
          words: batch.map((candidate) => candidate.selection),
          contexts: batch.map((candidate) => candidate.sentence),
          cues: batch.map((candidate) => candidate.cue),
          model,
          formHints,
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
            videoKey,
            accepted.map(({ candidate, persian, persianNote, lemma, formNote }) => ({
              selection: candidate.selection,
              sentence: candidate.sentence,
              result: {
                persian,
                persianNote,
                ...(lemma ? { lemma } : {}),
                ...(formNote ? { formNote } : {}),
                error: null,
                source: 'ai',
              },
              model,
              formHints,
            })),
          )
        }
      } catch (error) {
        const details = detailsFor(error, '')
        const status = details.httpStatus ?? statusOf(error)
        const limited =
          details.code === 'rate_limited' || details.code === 'quota' || status === 429
        const retryAfter = details.retryAfterSeconds
        if (limited) {
          cooldownUntilRef.current =
            Date.now() + Math.max(QUOTA_COOLDOWN_MS, (retryAfter ?? 0) * 1_000)
        } else if (status === 'FETCH_ERROR') {
          cooldownUntilRef.current = Date.now() + OFFLINE_COOLDOWN_MS
        } else {
          cooldownUntilRef.current = Date.now() + ERROR_COOLDOWN_MS
        }
      } finally {
        for (const candidate of batch) inFlightRef.current.delete(candidate.key)
        batchesInFlightRef.current = Math.max(0, batchesInFlightRef.current - 1)
      }
    }

    // One batch at a time: a seek warms the next window over several ticks
    // instead of fanning out across the whole key ring at once.
    const room = Math.max(0, MAX_IN_FLIGHT_BATCHES - batchesInFlightRef.current)
    if (room === 0) return
    void Promise.all(batches.slice(0, room).map(runBatch))
  }, [
    cues,
    enabled,
    formHints,
    generateBatch,
    lookaheadMinutes,
    minLevel,
    model,
    playing,
    queue,
    tap,
    time,
    videoKey,
  ])
}
