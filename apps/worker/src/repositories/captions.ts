import { eq } from 'drizzle-orm'
import type { CaptionTrack } from '@wortschatz/shared'
import { nowIso } from '../lib/ids'
import type { Db } from './db'
import * as t from './schema'

/** Transcripts stay fresh for 30 days, then the next view re-fetches them. */
export const CAPTIONS_TTL_MS = 30 * 24 * 60 * 60 * 1000

export interface CachedCaptions {
  title: string
  track: CaptionTrack
  fetchedAt: string
}

/** Fresh cached captions for a video, or null when absent or stale. */
export async function getCachedCaptions(db: Db, videoId: string): Promise<CachedCaptions | null> {
  const rows = await db
    .select()
    .from(t.videoCaptions)
    .where(eq(t.videoCaptions.videoId, videoId))
    .limit(1)
  const row = rows[0]
  if (!row) return null
  if (Date.now() - Date.parse(row.fetchedAt) > CAPTIONS_TTL_MS) return null
  try {
    const parsed = JSON.parse(row.captionsJson) as { track?: CaptionTrack }
    if (!parsed.track || !Array.isArray(parsed.track.cues)) return null
    return { title: row.title, track: parsed.track, fetchedAt: row.fetchedAt }
  } catch {
    return null
  }
}

/** Stores (or replaces) one video's captions for every user. */
export async function saveCaptions(
  db: Db,
  videoId: string,
  title: string,
  track: CaptionTrack,
): Promise<void> {
  await db
    .insert(t.videoCaptions)
    .values({ videoId, title, captionsJson: JSON.stringify({ track }), fetchedAt: nowIso() })
    .onConflictDoUpdate({
      target: t.videoCaptions.videoId,
      set: { title, captionsJson: JSON.stringify({ track }), fetchedAt: nowIso() },
    })
}
