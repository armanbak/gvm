import type { YoutubeHome } from '@wortschatz/shared'

/**
 * The last successful home payload, used as a paint-first seed on reload.
 * The live request still runs; the seed only removes the blank wait while the
 * worker fans out to YouTube for channels it has not cached yet.
 */
const CACHE_KEY = 'wortschatz:watch-home:v1'
const MAX_AGE_MS = 24 * 60 * 60 * 1000

interface WatchHomeSnapshot {
  home: YoutubeHome
  /** The channel selection the payload was requested for, order-insensitive. */
  channels: string[]
  savedAt: number
}

function selectionKey(ids: string[]): string {
  return [...ids].sort().join(',')
}

export function readWatchHomeCache(channelIds: string[]): YoutubeHome | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const snapshot = JSON.parse(raw) as Partial<WatchHomeSnapshot> | null
    if (!snapshot?.home || !Array.isArray(snapshot.channels)) return null
    if (Date.now() - (snapshot.savedAt ?? 0) > MAX_AGE_MS) return null
    // A different channel selection needs its own feed, so do not show one.
    if (selectionKey(snapshot.channels) !== selectionKey(channelIds)) return null
    return snapshot.home
  } catch {
    return null
  }
}

export function writeWatchHomeCache(home: YoutubeHome, channelIds: string[]): void {
  if (typeof window === 'undefined') return
  try {
    const snapshot: WatchHomeSnapshot = {
      home,
      channels: [...channelIds],
      savedAt: Date.now(),
    }
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(snapshot))
  } catch {
    /* a full or private-mode storage must never break the feed */
  }
}
