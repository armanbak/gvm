import { and, asc, eq } from 'drizzle-orm'
import { nowIso, ulid } from '../lib/ids'
import type { Db } from './db'
import * as t from './schema'

export interface GroupWithVideos {
  id: string
  name: string
  categoryId: string
  createdAt: string
  updatedAt: string
  videos: {
    id: string
    groupId: string
    kind: string
    videoId: string
    title: string
    createdAt: string
    updatedAt: string
  }[]
}

/** Every group with its videos, oldest group first. */
export async function listLibrary(db: Db, userId: string): Promise<GroupWithVideos[]> {
  const groups = await db
    .select()
    .from(t.videoGroups)
    .where(eq(t.videoGroups.userId, userId))
    .orderBy(asc(t.videoGroups.createdAt))
  const out: GroupWithVideos[] = []
  for (const group of groups) {
    const videos = await db
      .select()
      .from(t.videos)
      .where(and(eq(t.videos.userId, userId), eq(t.videos.groupId, group.id)))
      .orderBy(asc(t.videos.createdAt))
    out.push({ ...group, videos })
  }
  return out
}

export async function getGroup(db: Db, userId: string, id: string) {
  const rows = await db
    .select()
    .from(t.videoGroups)
    .where(and(eq(t.videoGroups.userId, userId), eq(t.videoGroups.id, id)))
    .limit(1)
  return rows[0] ?? null
}

export async function createGroup(
  db: Db,
  userId: string,
  name: string,
  categoryId: string,
): Promise<typeof t.videoGroups.$inferSelect> {
  const now = nowIso()
  const row = { id: ulid(), userId, name, categoryId, createdAt: now, updatedAt: now }
  await db.insert(t.videoGroups).values(row)
  return row
}

export async function renameGroup(db: Db, userId: string, id: string, name: string) {
  const updated = await db
    .update(t.videoGroups)
    .set({ name, updatedAt: nowIso() })
    .where(and(eq(t.videoGroups.userId, userId), eq(t.videoGroups.id, id)))
    .returning()
  return updated[0] ?? null
}

/** Deletes the group and its videos. The caller also deletes the category. */
export async function deleteGroup(db: Db, userId: string, id: string): Promise<boolean> {
  const group = await getGroup(db, userId, id)
  if (!group) return false
  await db.delete(t.videos).where(and(eq(t.videos.userId, userId), eq(t.videos.groupId, id)))
  await db.delete(t.videoGroups).where(and(eq(t.videoGroups.userId, userId), eq(t.videoGroups.id, id)))
  return true
}

export async function createVideo(
  db: Db,
  userId: string,
  groupId: string,
  videoId: string,
  title: string,
): Promise<(typeof t.videos.$inferSelect) | null> {
  const group = await getGroup(db, userId, groupId)
  if (!group) return null
  const now = nowIso()
  const row = {
    id: ulid(),
    userId,
    groupId,
    kind: 'youtube',
    videoId,
    title,
    createdAt: now,
    updatedAt: now,
  }
  try {
    await db.insert(t.videos).values(row)
  } catch {
    // UNIQUE(user_id, group_id, video_id): already saved there.
    return null
  }
  return row
}

export async function updateVideo(
  db: Db,
  userId: string,
  id: string,
  patch: { title?: string; groupId?: string },
) {
  if (patch.groupId) {
    const group = await getGroup(db, userId, patch.groupId)
    if (!group) return null
  }
  const updated = await db
    .update(t.videos)
    .set({ ...patch, updatedAt: nowIso() })
    .where(and(eq(t.videos.userId, userId), eq(t.videos.id, id)))
    .returning()
  return updated[0] ?? null
}

export async function deleteVideo(db: Db, userId: string, id: string): Promise<boolean> {
  const removed = await db
    .delete(t.videos)
    .where(and(eq(t.videos.userId, userId), eq(t.videos.id, id)))
    .returning({ id: t.videos.id })
  return removed.length > 0
}
