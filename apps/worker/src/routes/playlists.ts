import { Hono } from 'hono'
import { createSavedPlaylistSchema, importPlaylistVideosSchema } from '@wortschatz/shared'
import { HttpError, notFound } from '../lib/http'
import { parseJsonText } from '../lib/parse'
import { fetchPlaylistPage } from '../lib/youtube'
import { requireUser } from '../middleware/guards'
import { createCategory } from '../repositories/categories'
import { getDb } from '../repositories/db'
import { deletePlaylist, getPlaylist, listPlaylists, savePlaylist } from '../repositories/playlists'
import { createGroup, createVideo, getGroup, listLibrary } from '../repositories/videos'
import type { AppEnv } from '../types'

const GROUP_COLORS = ['indigo', 'teal', 'plum', 'sage', 'sand', 'clay', 'rose', 'slate'] as const

/**
 * Saved YouTube playlists: per-user references with pagination handled live
 * via /captions/playlist. Saving optionally creates (or links) a video group
 * so selected videos can be imported without bulk-copying huge playlists.
 */
export const playlistsRoutes = new Hono<AppEnv>()

playlistsRoutes.get('/', requireUser, async (c) => {
  const rows = await listPlaylists(getDb(c.env), c.get('userId')!)
  return c.json({ playlists: rows }, 200, { 'Cache-Control': 'no-store' })
})

playlistsRoutes.post('/', requireUser, async (c) => {
  const input = parseJsonText(await c.req.raw.text(), createSavedPlaylistSchema)
  const db = getDb(c.env)
  const userId = c.get('userId')!
  let title = input.title?.trim()
  let thumbnailUrl = input.thumbnailUrl
  let channelId = input.channelId
  let channelTitle = input.channelTitle
  let videoCountText = input.videoCountText
  if (!title) {
    try {
      const page = await fetchPlaylistPage(input.playlistId, null)
      title = page.title ?? input.playlistId
      thumbnailUrl = thumbnailUrl ?? page.thumbnailUrl ?? undefined
      channelId = channelId ?? page.channelId ?? undefined
      channelTitle = channelTitle ?? page.channelTitle ?? undefined
      videoCountText = videoCountText ?? page.videoCountText ?? undefined
    } catch {
      title = input.playlistId
    }
  }
  let groupId: string | null = input.groupId ?? null
  if (!groupId) {
    const existing = await listLibrary(db, userId)
    const color = GROUP_COLORS[existing.length % GROUP_COLORS.length]!
    const name = input.groupName?.trim() || title.slice(0, 60) || 'Playlist'
    const category = await createCategory(db, userId, { name, color })
    const group = await createGroup(db, userId, name, category.id)
    groupId = group.id
  } else {
    const group = await getGroup(db, userId, groupId)
    if (!group) throw notFound('That video group no longer exists.')
  }
  const playlist = await savePlaylist(db, userId, input.playlistId, title.slice(0, 300), groupId, {
    thumbnailUrl,
    channelId: channelId ?? null,
    channelTitle,
    videoCountText,
  })
  return c.json({ playlist }, 201, { 'Cache-Control': 'no-store' })
})

playlistsRoutes.post('/:id/import', requireUser, async (c) => {
  const input = parseJsonText(await c.req.raw.text(), importPlaylistVideosSchema)
  const db = getDb(c.env)
  const userId = c.get('userId')!
  const saved = await getPlaylist(db, userId, c.req.param('id'))
  if (!saved) throw notFound('That playlist no longer exists.')
  const group = await getGroup(db, userId, input.groupId)
  if (!group) throw notFound('That video group no longer exists.')
  let added = 0
  let skipped = 0
  for (const item of input.videos) {
    // createVideo returns null on duplicate (UNIQUE user/group/video).
    const created = await createVideo(
      db,
      userId,
      input.groupId,
      item.videoId,
      item.title.slice(0, 120),
      {
        thumbnailUrl: item.thumbnailUrl,
        channelId: item.channelId,
        channelTitle: item.channelTitle,
        durationText: item.durationText,
      },
    )
    if (created) added += 1
    else skipped += 1
  }
  return c.json({ added, skipped }, 200, { 'Cache-Control': 'no-store' })
})

playlistsRoutes.delete('/:id', requireUser, async (c) => {
  const removed = await deletePlaylist(getDb(c.env), c.get('userId')!, c.req.param('id'))
  if (!removed) throw notFound('That playlist no longer exists.')
  return c.json({ ok: true }, 200, { 'Cache-Control': 'no-store' })
})

export function playlistSaveError(error: unknown): HttpError {
  void error
  return new HttpError(502, 'bad_gateway', 'That playlist could not be saved. Try again.')
}
