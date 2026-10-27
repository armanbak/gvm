import { and, asc, eq } from 'drizzle-orm'
import { nowIso, ulid } from '../lib/ids'
import type { Db } from './db'
import * as t from './schema'

export interface SavedPlaylistRow {
  id: string
  playlistId: string
  title: string
  groupId: string | null
  thumbnailUrl: string | null
  channelId: string | null
  channelTitle: string | null
  videoCountText: string | null
  createdAt: string
  updatedAt: string
}

export interface SavedPlaylistMeta {
  thumbnailUrl?: string | null
  channelId?: string | null
  channelTitle?: string | null
  videoCountText?: string | null
}

function toRow(row: typeof t.savedPlaylists.$inferSelect): SavedPlaylistRow {
  return {
    id: row.id,
    playlistId: row.playlistId,
    title: row.title,
    groupId: row.groupId,
    thumbnailUrl: row.thumbnailUrl,
    channelId: row.channelId,
    channelTitle: row.channelTitle,
    videoCountText: row.videoCountText,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function listPlaylists(db: Db, userId: string): Promise<SavedPlaylistRow[]> {
  const rows = await db
    .select()
    .from(t.savedPlaylists)
    .where(eq(t.savedPlaylists.userId, userId))
    .orderBy(asc(t.savedPlaylists.createdAt))
  return rows.map(toRow)
}

export async function getPlaylist(db: Db, userId: string, id: string) {
  const rows = await db
    .select()
    .from(t.savedPlaylists)
    .where(and(eq(t.savedPlaylists.userId, userId), eq(t.savedPlaylists.id, id)))
    .limit(1)
  return rows[0] ? toRow(rows[0]) : null
}

export async function savePlaylist(
  db: Db,
  userId: string,
  playlistId: string,
  title: string,
  groupId: string | null,
  meta: SavedPlaylistMeta = {},
): Promise<SavedPlaylistRow | null> {
  const now = nowIso()
  const existing = await db
    .select()
    .from(t.savedPlaylists)
    .where(and(eq(t.savedPlaylists.userId, userId), eq(t.savedPlaylists.playlistId, playlistId)))
    .limit(1)
  if (existing[0]) {
    const patch: Partial<typeof t.savedPlaylists.$inferInsert> = {
      title,
      groupId,
      updatedAt: now,
    }
    if (meta.thumbnailUrl !== undefined) patch.thumbnailUrl = meta.thumbnailUrl
    if (meta.channelId !== undefined) patch.channelId = meta.channelId
    if (meta.channelTitle !== undefined) patch.channelTitle = meta.channelTitle
    if (meta.videoCountText !== undefined) patch.videoCountText = meta.videoCountText
    const updated = await db
      .update(t.savedPlaylists)
      .set(patch)
      .where(and(eq(t.savedPlaylists.userId, userId), eq(t.savedPlaylists.id, existing[0].id)))
      .returning()
    return updated[0] ? toRow(updated[0]) : null
  }
  const row = {
    id: ulid(),
    userId,
    playlistId,
    title,
    groupId,
    thumbnailUrl: meta.thumbnailUrl ?? null,
    channelId: meta.channelId ?? null,
    channelTitle: meta.channelTitle ?? null,
    videoCountText: meta.videoCountText ?? null,
    createdAt: now,
    updatedAt: now,
  }
  await db.insert(t.savedPlaylists).values(row)
  return toRow(row)
}

export async function deletePlaylist(db: Db, userId: string, id: string): Promise<boolean> {
  const removed = await db
    .delete(t.savedPlaylists)
    .where(and(eq(t.savedPlaylists.userId, userId), eq(t.savedPlaylists.id, id)))
    .returning({ id: t.savedPlaylists.id })
  return removed.length > 0
}
