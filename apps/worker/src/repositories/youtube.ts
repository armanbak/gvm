import { and, desc, eq, lt } from 'drizzle-orm'
import type { FollowedChannel, WatchHistoryItem, YoutubeChannelCategory } from '@wortschatz/shared'
import { nowIso, ulid } from '../lib/ids'
import type { Db } from './db'
import * as t from './schema'

export interface FollowChannelRowInput {
  channelId: string
  title: string
  handle: string
  avatarUrl: string
  bannerUrl: string
  description: string
  subscriberText: string
  category: YoutubeChannelCategory
}

function toFollowed(row: typeof t.followedChannels.$inferSelect): FollowedChannel {
  return {
    id: row.id,
    channelId: row.channelId,
    title: row.title,
    handle: row.handle,
    avatarUrl: row.avatarUrl,
    bannerUrl: row.bannerUrl,
    description: row.description,
    subscriberText: row.subscriberText,
    category: row.category as YoutubeChannelCategory,
    createdAt: row.createdAt,
  }
}

export async function listFollowedChannels(db: Db, userId: string): Promise<FollowedChannel[]> {
  const rows = await db
    .select()
    .from(t.followedChannels)
    .where(eq(t.followedChannels.userId, userId))
    .orderBy(desc(t.followedChannels.createdAt))
  return rows.map(toFollowed)
}

export async function isFollowing(db: Db, userId: string, channelId: string): Promise<boolean> {
  const rows = await db
    .select({ id: t.followedChannels.id })
    .from(t.followedChannels)
    .where(and(eq(t.followedChannels.userId, userId), eq(t.followedChannels.channelId, channelId)))
    .limit(1)
  return rows.length > 0
}

export async function followChannel(
  db: Db,
  userId: string,
  input: FollowChannelRowInput,
): Promise<FollowedChannel> {
  const now = nowIso()
  const rows = await db
    .insert(t.followedChannels)
    .values({
      id: ulid(),
      userId,
      channelId: input.channelId,
      title: input.title.slice(0, 300),
      handle: input.handle.slice(0, 300),
      avatarUrl: input.avatarUrl.slice(0, 2000),
      bannerUrl: input.bannerUrl.slice(0, 2000),
      description: input.description.slice(0, 2000),
      subscriberText: input.subscriberText.slice(0, 80),
      category: input.category,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [t.followedChannels.userId, t.followedChannels.channelId],
      set: {
        title: input.title.slice(0, 300),
        handle: input.handle.slice(0, 300),
        avatarUrl: input.avatarUrl.slice(0, 2000),
        bannerUrl: input.bannerUrl.slice(0, 2000),
        description: input.description.slice(0, 2000),
        subscriberText: input.subscriberText.slice(0, 80),
        category: input.category,
        updatedAt: now,
      },
    })
    .returning()
  return toFollowed(rows[0]!)
}

export async function unfollowChannel(db: Db, userId: string, channelId: string): Promise<boolean> {
  const removed = await db
    .delete(t.followedChannels)
    .where(and(eq(t.followedChannels.userId, userId), eq(t.followedChannels.channelId, channelId)))
    .returning({ id: t.followedChannels.id })
  return removed.length > 0
}

export interface HistoryInput {
  videoId: string
  title?: string
  channelId?: string | null
  channelTitle?: string
  thumbnailUrl?: string
  durationText?: string | null
  positionSeconds?: number
  durationSeconds?: number | null
}

function toHistory(row: typeof t.watchHistory.$inferSelect): WatchHistoryItem {
  return {
    id: row.id,
    videoId: row.videoId,
    title: row.title,
    channelId: row.channelId,
    channelTitle: row.channelTitle,
    thumbnailUrl: row.thumbnailUrl,
    durationText: row.durationText,
    positionSeconds: row.positionSeconds,
    durationSeconds: row.durationSeconds,
    watchedAt: row.watchedAt,
  }
}

export async function listHistory(db: Db, userId: string, limit = 40): Promise<WatchHistoryItem[]> {
  const rows = await db
    .select()
    .from(t.watchHistory)
    .where(eq(t.watchHistory.userId, userId))
    .orderBy(desc(t.watchHistory.watchedAt))
    .limit(Math.min(100, Math.max(1, limit)))
  return rows.map(toHistory)
}

/**
 * One row per (user, video). Metadata is only overwritten when supplied, so a
 * lightweight progress sync from the player never erases the card details.
 */
export async function upsertHistory(
  db: Db,
  userId: string,
  input: HistoryInput,
): Promise<WatchHistoryItem> {
  const now = nowIso()
  const existing = await db
    .select()
    .from(t.watchHistory)
    .where(and(eq(t.watchHistory.userId, userId), eq(t.watchHistory.videoId, input.videoId)))
    .limit(1)
  if (existing[0]) {
    const patch: Partial<typeof t.watchHistory.$inferInsert> = {
      watchedAt: now,
      updatedAt: now,
    }
    if (input.title !== undefined) patch.title = input.title.slice(0, 300)
    if (input.channelId !== undefined) patch.channelId = input.channelId
    if (input.channelTitle !== undefined) patch.channelTitle = input.channelTitle.slice(0, 300)
    if (input.thumbnailUrl !== undefined) patch.thumbnailUrl = input.thumbnailUrl.slice(0, 2000)
    if (input.durationText !== undefined) patch.durationText = input.durationText
    if (input.positionSeconds !== undefined)
      patch.positionSeconds = Math.round(input.positionSeconds)
    if (input.durationSeconds !== undefined) {
      patch.durationSeconds =
        input.durationSeconds === null ? null : Math.round(input.durationSeconds)
    }
    const rows = await db
      .update(t.watchHistory)
      .set(patch)
      .where(and(eq(t.watchHistory.userId, userId), eq(t.watchHistory.videoId, input.videoId)))
      .returning()
    await trimHistory(db, userId)
    return toHistory(rows[0]!)
  }
  const row = {
    id: ulid(),
    userId,
    videoId: input.videoId,
    title: (input.title ?? 'YouTube video').slice(0, 300),
    channelId: input.channelId ?? null,
    channelTitle: (input.channelTitle ?? '').slice(0, 300),
    thumbnailUrl: input.thumbnailUrl ?? `https://i.ytimg.com/vi/${input.videoId}/hqdefault.jpg`,
    durationText: input.durationText ?? null,
    positionSeconds: Math.round(input.positionSeconds ?? 0),
    durationSeconds:
      input.durationSeconds === undefined || input.durationSeconds === null
        ? null
        : Math.round(input.durationSeconds),
    watchedAt: now,
    createdAt: now,
    updatedAt: now,
  }
  await db.insert(t.watchHistory).values(row)
  await trimHistory(db, userId)
  return toHistory(row)
}

/** Keep the resume shelf bounded even after years of browsing. */
async function trimHistory(db: Db, userId: string): Promise<void> {
  const rows = await db
    .select({ watchedAt: t.watchHistory.watchedAt })
    .from(t.watchHistory)
    .where(eq(t.watchHistory.userId, userId))
    .orderBy(desc(t.watchHistory.watchedAt))
    .limit(1)
    .offset(100)
  const cutoff = rows[0]?.watchedAt
  if (!cutoff) return
  await db
    .delete(t.watchHistory)
    .where(and(eq(t.watchHistory.userId, userId), lt(t.watchHistory.watchedAt, cutoff)))
}

export async function deleteHistory(db: Db, userId: string, videoId: string): Promise<boolean> {
  const removed = await db
    .delete(t.watchHistory)
    .where(and(eq(t.watchHistory.userId, userId), eq(t.watchHistory.videoId, videoId)))
    .returning({ id: t.watchHistory.id })
  return removed.length > 0
}

export async function clearHistory(db: Db, userId: string): Promise<void> {
  await db.delete(t.watchHistory).where(eq(t.watchHistory.userId, userId))
}

/* ------------------------------------------------------------ shared cache */

export interface CachedJson<T> {
  value: T
  ageMs: number
}

/**
 * Cached JSON regardless of age, with the age attached. Feed routes use this
 * for stale-while-revalidate: an expired entry still paints instantly while a
 * background refresh replaces it.
 */
export async function readCachedJson<T>(db: Db, key: string): Promise<CachedJson<T> | null> {
  const rows = await db
    .select()
    .from(t.youtubeCache)
    .where(eq(t.youtubeCache.cacheKey, key))
    .limit(1)
  const row = rows[0]
  if (!row) return null
  const fetchedAt = Date.parse(row.fetchedAt)
  try {
    return {
      value: JSON.parse(row.payloadJson) as T,
      ageMs: Number.isFinite(fetchedAt) ? Date.now() - fetchedAt : Number.POSITIVE_INFINITY,
    }
  } catch {
    return null
  }
}

export async function getCachedJson<T>(db: Db, key: string, ttlMs: number): Promise<T | null> {
  const cached = await readCachedJson<T>(db, key)
  if (!cached || cached.ageMs > ttlMs) return null
  return cached.value
}

export async function setCachedJson(db: Db, key: string, payload: unknown): Promise<void> {
  await db
    .insert(t.youtubeCache)
    .values({ cacheKey: key, payloadJson: JSON.stringify(payload), fetchedAt: nowIso() })
    .onConflictDoUpdate({
      target: t.youtubeCache.cacheKey,
      set: { payloadJson: JSON.stringify(payload), fetchedAt: nowIso() },
    })
}
