import { aiWordSchemaFlexible, type AiWord } from '@wortschatz/shared'
import { MAX_QUEUE_ITEMS, type QueueItem } from './queueSlice'

/** One fetched full meaning waiting to be saved: the queue item plus its entry. */
export interface CachedLookup {
  item: QueueItem
  word: AiWord
}

const STORAGE_KEY = 'wortschatz.videoResults.v1'
/** Exported for tests: the localStorage key mirroring fetched full meanings. */
export const RESULTS_STORAGE_KEY = STORAGE_KEY

function isQueueItem(value: unknown): value is QueueItem {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as QueueItem).id === 'string' &&
    typeof (value as QueueItem).surface === 'string' &&
    typeof (value as QueueItem).sentence === 'string'
  )
}

/**
 * Reads cached full meanings back: drops garbage rows and entries that no
 * longer validate (schema drift self-heals via refetch), keeps the newest
 * first-seen order, and caps at the queue's absolute limit.
 */
export function loadCachedResults(): CachedLookup[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    const out: CachedLookup[] = []
    for (const entry of parsed) {
      if (typeof entry !== 'object' || entry === null) continue
      const { item, word } = entry as { item: unknown; word: unknown }
      if (!isQueueItem(item)) continue
      // Flexible contract, like the worker's: entries it accepted stay cached.
      const checked = aiWordSchemaFlexible.safeParse(word)
      if (!checked.success) continue
      out.push({ item, word: checked.data })
      if (out.length >= MAX_QUEUE_ITEMS) break
    }
    return out
  } catch {
    return []
  }
}

/**
 * Keeps only cached meanings whose item is still queued (removing a word
 * drops its meaning), preferring the live queue item over the snapshot.
 */
export function linkCachedResults(cached: CachedLookup[], queue: QueueItem[]): CachedLookup[] {
  const live = new Map(queue.map((item) => [item.id, item]))
  const out: CachedLookup[] = []
  const seen = new Set<string>()
  for (const entry of cached) {
    const current = live.get(entry.item.id)
    if (!current || seen.has(current.id)) continue
    seen.add(current.id)
    out.push({ item: current, word: entry.word })
  }
  return out
}

/** Local mirror so fetched full meanings survive a reload. */
export function persistCachedResults(results: CachedLookup[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(results.slice(0, MAX_QUEUE_ITEMS)))
  } catch {
    /* private mode or quota: the meanings simply do not survive a refresh */
  }
}

/** Removes cached meanings, e.g. after their words were saved to the library. */
export function removeCachedResults(ids: Set<string> | string[]): void {
  const gone = Array.isArray(ids) ? new Set(ids) : ids
  if (gone.size === 0) return
  persistCachedResults(loadCachedResults().filter((entry) => !gone.has(entry.item.id)))
}
