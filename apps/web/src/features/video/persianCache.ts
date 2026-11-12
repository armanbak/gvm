import type { PersianResult } from './persian'

// v4: instant answers now carry a sentence explanation, so old entries
// without one are stale.
const CACHE_PREFIX = 'wortschatz.persianCache.v4:'
const MAX_ENTRIES = 400

interface Entry {
  persian: string
  persianNote: string | null
  source: 'library' | 'ai'
  updatedAt: number
}

/** In-memory mirror: taps within one session never even parse localStorage. */
const memory = new Map<string, Map<string, Entry>>()

/** Stable key for one sense: the same surface+sentence reuses its answer. */
export function persianCacheKey(selection: string, sentence: string): string {
  return `${selection.trim().toLocaleLowerCase('de')}|||${sentence.trim()}`
}

function storageKey(videoKey: string): string {
  return `${CACHE_PREFIX}${encodeURIComponent(videoKey)}`
}

function load(videoKey: string): Map<string, Entry> {
  const cached = memory.get(videoKey)
  if (cached) return cached
  const entries = new Map<string, Entry>()
  memory.set(videoKey, entries)
  if (typeof localStorage === 'undefined') return entries
  try {
    const raw = localStorage.getItem(storageKey(videoKey))
    if (!raw) return entries
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return entries
    for (const row of parsed) {
      if (typeof row !== 'object' || row === null) continue
      const { key, persian, persianNote, source, updatedAt } = row as Partial<Entry> & {
        key?: unknown
      }
      if (typeof key !== 'string' || typeof persian !== 'string') continue
      entries.set(key, {
        persian,
        persianNote: typeof persianNote === 'string' ? persianNote : null,
        source: source === 'library' ? 'library' : 'ai',
        updatedAt: typeof updatedAt === 'number' ? updatedAt : 0,
      })
    }
  } catch {
    /* corrupt cache self-heals on the next answer */
  }
  return entries
}

function persist(videoKey: string, entries: Map<string, Entry>): void {
  if (typeof localStorage === 'undefined') return
  try {
    const rows = [...entries.entries()]
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
      .slice(0, MAX_ENTRIES)
      .map(([key, entry]) => ({ key, ...entry }))
    localStorage.setItem(storageKey(videoKey), JSON.stringify(rows))
  } catch {
    /* private mode or quota: the session cache still works */
  }
}

/** Reads one video's cached instant meaning for this exact sense. */
export function readPersianCache(
  videoKey: string | null | undefined,
  selection: string,
  sentence: string,
): PersianResult | null {
  if (!videoKey) return null
  const hit = load(videoKey).get(persianCacheKey(selection, sentence))
  if (!hit) return null
  return {
    persian: hit.persian,
    persianNote: hit.persianNote,
    error: null,
    source: hit.source,
  }
}

export interface PersianCacheWrite {
  selection: string
  sentence: string
  result: PersianResult
}

/**
 * Stores a batch of answers in one video's bucket. Prefetch writes eight
 * answers at a time; persisting once keeps the main thread out of
 * localStorage for every item.
 */
export function writePersianCacheMany(
  videoKey: string | null | undefined,
  writes: PersianCacheWrite[],
): void {
  if (!videoKey || writes.length === 0) return
  const entries = load(videoKey)
  const updatedAt = Date.now()
  let changed = false
  for (const { selection, sentence, result } of writes) {
    if (!result.persian) continue
    entries.set(persianCacheKey(selection, sentence), {
      persian: result.persian,
      persianNote: result.persianNote,
      source: result.source === 'library' ? 'library' : 'ai',
      updatedAt,
    })
    changed = true
  }
  if (!changed) return
  if (entries.size > MAX_ENTRIES) {
    const oldest = [...entries.entries()].sort((a, b) => a[1].updatedAt - b[1].updatedAt)
    for (const [key] of oldest.slice(0, entries.size - MAX_ENTRIES)) entries.delete(key)
  }
  persist(videoKey, entries)
}

/** Stores one answer in this video's bucket, isolated from every other video. */
export function writePersianCache(
  videoKey: string | null | undefined,
  selection: string,
  sentence: string,
  result: PersianResult,
): void {
  writePersianCacheMany(videoKey, [{ selection, sentence, result }])
}

/** One decoded row for the cache manager in the player settings. */
export interface PersianCacheEntry {
  selection: string
  sentence: string
  result: PersianResult
  updatedAt: number
}

function splitKey(key: string): { selection: string; sentence: string } {
  const at = key.indexOf('|||')
  if (at < 0) return { selection: key, sentence: '' }
  return { selection: key.slice(0, at), sentence: key.slice(at + 3) }
}

/** Newest first, so the list reads like a recent-lookups panel. */
export function listPersianCache(videoKey: string | null | undefined): PersianCacheEntry[] {
  if (!videoKey) return []
  return [...load(videoKey).entries()]
    .map(([key, entry]) => {
      const { selection, sentence } = splitKey(key)
      return {
        selection,
        sentence,
        updatedAt: entry.updatedAt,
        result: {
          persian: entry.persian,
          persianNote: entry.persianNote,
          error: null,
          source: entry.source,
        },
      }
    })
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

/** Drops one cached sense; the next tap on it asks the model again. */
export function removePersianCache(
  videoKey: string | null | undefined,
  selection: string,
  sentence: string,
): boolean {
  if (!videoKey) return false
  const entries = load(videoKey)
  const removed = entries.delete(persianCacheKey(selection, sentence))
  if (removed) persist(videoKey, entries)
  return removed
}

/** Forgets every generated meaning for one video, keeping other videos intact. */
export function clearPersianCache(videoKey: string | null | undefined): void {
  if (!videoKey) return
  const entries = load(videoKey)
  if (entries.size === 0) return
  entries.clear()
  persist(videoKey, entries)
}

/** Test hook: forget everything held in memory (localStorage is untouched). */
export function clearPersianMemory(): void {
  memory.clear()
}
