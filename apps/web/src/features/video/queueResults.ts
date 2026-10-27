import { aiWordSchemaFlexible, type AiWord } from '@wortschatz/shared'
import { MAX_QUEUE_ITEMS, queueItemVideoKey, type QueueItem } from './queueSlice'

/** One fetched full meaning waiting to be saved: the queue item plus its entry. */
export interface CachedLookup {
  item: QueueItem
  word: AiWord
}

const RESULTS_PREFIX = 'wortschatz.videoResults.v2:'
const DISMISSED_PREFIX = 'wortschatz.videoDismissed.v2:'
const LEGACY_RESULTS_KEY = 'wortschatz.videoResults.v1'
const LEGACY_DISMISSED_KEY = 'wortschatz.videoDismissed.v1'

/** Per-video storage key for fetched full meanings. */
export function resultsStorageKey(videoKey: string): string {
  return `${RESULTS_PREFIX}${encodeURIComponent(videoKey)}`
}
/** Per-video storage key for manually cleared ids. */
export function dismissedStorageKey(videoKey: string): string {
  return `${DISMISSED_PREFIX}${encodeURIComponent(videoKey)}`
}
/** Exported for tests: the legacy flat key, now only a migration source. */
export const RESULTS_STORAGE_KEY = LEGACY_RESULTS_KEY
/** Exported for tests: the legacy flat dismissed key. */
export const DISMISSED_STORAGE_KEY = LEGACY_DISMISSED_KEY

function isQueueItem(value: unknown): value is QueueItem {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as QueueItem).id === 'string' &&
    typeof (value as QueueItem).surface === 'string' &&
    typeof (value as QueueItem).sentence === 'string'
  )
}

function parseResults(raw: string | null): CachedLookup[] {
  if (!raw) return []
  try {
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

function readLegacyResults(videoKey: string | undefined): CachedLookup[] {
  if (!videoKey || typeof localStorage === 'undefined') return []
  const raw = localStorage.getItem(LEGACY_RESULTS_KEY)
  return parseResults(raw).filter((entry) => queueItemVideoKey(entry.item) === videoKey)
}

/**
 * Reads cached full meanings back: drops garbage rows and entries that no
 * longer validate (schema drift self-heals via refetch), keeps the newest
 * first-seen order, and caps at the queue's absolute limit. With a `videoKey`
 * it reads only that video's bucket; absent keeps the legacy global behaviour.
 */
export function loadCachedResults(videoKey?: string): CachedLookup[] {
  if (typeof localStorage === 'undefined') return []
  try {
    if (!videoKey) return parseResults(localStorage.getItem(LEGACY_RESULTS_KEY))
    const key = resultsStorageKey(videoKey)
    const raw = localStorage.getItem(key)
    if (raw !== null) return parseResults(raw)
    const migrated = readLegacyResults(videoKey)
    if (migrated.length > 0) {
      try {
        localStorage.setItem(key, JSON.stringify(migrated))
      } catch {
        /* private mode */
      }
    }
    return migrated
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

/** Local mirror so fetched full meanings survive a reload in their video bucket. */
export function persistCachedResults(results: CachedLookup[], videoKey?: string): void {
  if (typeof localStorage === 'undefined') return
  try {
    const key = videoKey ? resultsStorageKey(videoKey) : LEGACY_RESULTS_KEY
    localStorage.setItem(key, JSON.stringify(results.slice(0, MAX_QUEUE_ITEMS)))
  } catch {
    /* private mode or quota: the meanings simply do not survive a refresh */
  }
}

/** Removes cached meanings, e.g. after their words were saved to the library. */
export function removeCachedResults(ids: Set<string> | string[], videoKey?: string): void {
  const gone = Array.isArray(ids) ? new Set(ids) : ids
  if (gone.size === 0) return
  persistCachedResults(
    loadCachedResults(videoKey).filter((entry) => !gone.has(entry.item.id)),
    videoKey,
  )
}

/**
 * Words whose fetched meaning the user cleared on purpose. They stay queued
 * for a later manual retry, but the auto-fetch must not immediately re-add
 * them — otherwise "clear" could never stick.
 */
export function loadDismissedIds(videoKey?: string): Set<string> {
  if (typeof localStorage === 'undefined') return new Set()
  try {
    const key = videoKey ? dismissedStorageKey(videoKey) : LEGACY_DISMISSED_KEY
    let raw = localStorage.getItem(key)
    if (raw === null && videoKey) {
      // One-time migration: legacy dismissed ids are global, so only keep ids
      // whose queued rows belong to this video (when the queue still has them).
      raw = localStorage.getItem(LEGACY_DISMISSED_KEY)
    }
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((id): id is string => typeof id === 'string'))
  } catch {
    return new Set()
  }
}

/** Persists manually-cleared ids so they survive a reload. */
export function persistDismissedIds(ids: Set<string> | string[], videoKey?: string): void {
  if (typeof localStorage === 'undefined') return
  try {
    const list = Array.isArray(ids) ? ids : [...ids]
    const key = videoKey ? dismissedStorageKey(videoKey) : LEGACY_DISMISSED_KEY
    localStorage.setItem(key, JSON.stringify(list.slice(0, MAX_QUEUE_ITEMS)))
  } catch {
    /* private mode or quota: auto-fetch may simply refetch after a refresh */
  }
}
