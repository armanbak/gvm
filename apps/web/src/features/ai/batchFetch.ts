import {
  findMissingWords,
  type AiInvalidWord,
  type AiRequest,
  type AiSlot,
  type AiWord,
} from '@wortschatz/shared'
import { detailsFor } from '../account/apiError'

/** One batch that came back with nothing usable, kept with its reason. */
export interface BatchFailure {
  batchIndex: number
  words: string[]
  error: unknown
  slot?: AiSlot
}

/** One model entry the worker rejected while its siblings passed. */
export interface InvalidReport {
  batchIndex: number
  /** Position inside the model's answer for that batch. */
  index: number
  lemma: string | null
  message: string
}

export interface BatchOutcome {
  found: AiWord[]
  missed: string[]
  failures: BatchFailure[]
  invalid: InvalidReport[]
  /** Human-readable notes, e.g. disclosed multi-key failovers. Never silent. */
  notices: string[]
}

export interface BatchRunnerOptions {
  queue: string[]
  batchSize?: number
  model?: string
  keyOffset?: number
  send: (request: AiRequest) => Promise<{
    words: AiWord[]
    invalid?: AiInvalidWord[]
    slot?: AiSlot
  }>
  /**
   * Builds the request for one batch. Defaults to a context-free `generate`
   * call (bulk import). The Watch queue passes one that attaches per-word
   * context sentences plus the model, keeping every word's sentence sense.
   */
  makeRequest?: (
    batch: string[],
    index: number,
    batchCount: number,
    keyOffset: number,
    model: string | undefined,
  ) => AiRequest
  /** Called as batches complete; waitSeconds ticks down during backoff. */
  onProgress?: (done: number, total: number, waitSeconds: number | null) => void
  isAborted?: () => boolean
}

const BATCH_SIZE = 5
/** Explicit, visible waits before giving up on rate-limited batches. */
const MAX_BACKOFF_WAITS = 3
const FALLBACK_WAIT_SECONDS = 20
const MAX_WAIT_SECONDS = 60

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function waitSecondsFor(error: unknown): number | null {
  const details = detailsFor(error, '')
  // Only our own rate guard is worth waiting out: Google quota already walked
  // every key server-side, so waiting here would just stall before failing.
  if (details.code !== 'rate_limited') return null
  const seconds = details.retryAfterSeconds ?? FALLBACK_WAIT_SECONDS
  return Math.min(Math.max(Math.ceil(seconds), 1), MAX_WAIT_SECONDS)
}

/**
 * Sends one word list in small batches, one at a time. Every batch that fails
 * is recorded with its reason — nothing is swallowed. Rate-limited batches
 * wait visibly (countdown via onProgress) up to three times per run, then are
 * recorded as missed like any other failure. No silent retries, ever.
 */
export async function runBatches(options: BatchRunnerOptions): Promise<BatchOutcome> {
  const { queue, batchSize = BATCH_SIZE, model, send, makeRequest, onProgress, isAborted } = options
  const keyOffset = options.keyOffset ?? Math.floor(Math.random() * 4096)
  const batches: string[][] = []
  for (let i = 0; i < queue.length; i += batchSize) batches.push(queue.slice(i, i + batchSize))

  const found: AiWord[] = []
  const missed: string[] = []
  const failures: BatchFailure[] = []
  const invalid: InvalidReport[] = []
  const notices: string[] = []
  let waitsUsed = 0

  onProgress?.(0, batches.length, null)
  for (const [index, batch] of batches.entries()) {
    if (isAborted?.()) break
    onProgress?.(index, batches.length, null)
    let answered = false
    while (!answered) {
      if (isAborted?.()) break
      try {
        const answer = await send(
          makeRequest
            ? makeRequest(batch, index, batches.length, keyOffset, model)
            : {
                task: 'generate',
                model,
                words: batch,
                batchIndex: index,
                batchCount: batches.length,
                keyOffset,
              },
        )
        if (isAborted?.()) break
        answered = true
        found.push(...answer.words)
        for (const entry of answer.invalid ?? []) {
          invalid.push({ batchIndex: index, index: entry.index, lemma: entry.lemma, message: entry.message })
        }
        if (answer.slot && answer.slot.tried.length > 1) {
          notices.push(
            `Batch ${index + 1} was answered by key ${answer.slot.index + 1} of ${answer.slot.count} after trying ${answer.slot.tried.length} keys.`,
          )
        }
        if (answer.words.length === 0) {
          failures.push({ batchIndex: index, words: batch, error: null, slot: answer.slot })
          missed.push(...batch)
        } else {
          missed.push(...findMissingWords(batch, answer.words.map((word) => word.lemma)))
        }
      } catch (err) {
        const wait = waitsUsed < MAX_BACKOFF_WAITS ? waitSecondsFor(err) : null
        if (wait !== null) {
          waitsUsed += 1
          for (let left = wait; left > 0; left -= 1) {
            if (isAborted?.()) break
            onProgress?.(index, batches.length, left)
            await sleep(1000)
          }
          continue
        }
        answered = true
        failures.push({ batchIndex: index, words: batch, error: err })
        missed.push(...batch)
      }
    }
    onProgress?.(index + 1, batches.length, null)
  }
  return { found, missed, failures, invalid, notices }
}

/** Slots referenced by a batch failure, for the technical details view. */
export function slotText(slot: AiSlot | undefined): string | null {
  if (!slot) return null
  return `key ${slot.index + 1} of ${slot.count} (tried ${slot.tried.map((s) => s + 1).join(', ')})`
}

/**
 * Lemmas behind validation-rejected entries, de-duplicated in first-seen
 * order. Entries without a lemma cannot be resent, so they are skipped.
 * Used for the one-by-one invalid retry: a single tricky word (e.g. an
 * inflected adjective or a bare reflexive verb) gets the model's full
 * attention instead of sharing a batch of ten.
 */
export function invalidRetryWords(invalid: InvalidReport[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const entry of invalid) {
    const lemma = entry.lemma?.trim()
    if (!lemma || seen.has(lemma)) continue
    seen.add(lemma)
    out.push(lemma)
  }
  return out
}
