import { Hono } from 'hono'
import {
  createLibraryVideoSchema,
  createVideoGroupSchema,
  updateLibraryVideoSchema,
} from '@wortschatz/shared'
import { HttpError, notFound } from '../lib/http'
import { parseJsonText } from '../lib/parse'
import { requireUser } from '../middleware/guards'
import { createCategory, deleteCategory, updateCategory } from '../repositories/categories'
import { getDb } from '../repositories/db'
import { renameSectionByName } from '../repositories/sections'
import {
  createGroup,
  createVideo,
  deleteGroup,
  deleteVideo,
  getGroup,
  getVideo,
  listLibrary,
  renameGroup,
  updateVideo,
} from '../repositories/videos'
import type { AppEnv } from '../types'

/** Colors cycle so each new video group looks distinct in the Library. */
const GROUP_COLORS = ['indigo', 'teal', 'plum', 'sage', 'sand', 'clay', 'rose', 'slate'] as const

/**
 * The Watch library: named groups (each backed by a real category, created
 * and renamed in lockstep) and the videos inside them. Learned words are
 * filed into a section named after the video, inside the group's category.
 */
export const videosRoutes = new Hono<AppEnv>()

videosRoutes.get('/library', requireUser, async (c) => {
  const groups = await listLibrary(getDb(c.env), c.get('userId')!)
  return c.json({ groups }, 200, { 'Cache-Control': 'no-store' })
})

videosRoutes.post('/groups', requireUser, async (c) => {
  const input = parseJsonText(await c.req.raw.text(), createVideoGroupSchema)
  const db = getDb(c.env)
  const userId = c.get('userId')!
  const existing = await listLibrary(db, userId)
  const color = GROUP_COLORS[existing.length % GROUP_COLORS.length]!
  const category = await createCategory(db, userId, { name: input.name, color })
  const group = await createGroup(db, userId, input.name, category.id)
  return c.json({ group }, 201, { 'Cache-Control': 'no-store' })
})

videosRoutes.put('/groups/:id', requireUser, async (c) => {
  const input = parseJsonText(await c.req.raw.text(), createVideoGroupSchema)
  const db = getDb(c.env)
  const userId = c.get('userId')!
  const group = await renameGroup(db, userId, c.req.param('id'), input.name)
  if (!group) throw notFound('That video group no longer exists.')
  // The category mirrors the group name, so the Library stays truthful.
  await updateCategory(db, userId, group.categoryId, { name: input.name })
  return c.json({ group }, 200, { 'Cache-Control': 'no-store' })
})

videosRoutes.delete('/groups/:id', requireUser, async (c) => {
  const db = getDb(c.env)
  const userId = c.get('userId')!
  const group = await getGroup(db, userId, c.req.param('id'))
  if (!group) throw notFound('That video group no longer exists.')
  await deleteGroup(db, userId, group.id)
  // Words learned from its videos stay in the library; only the folder goes.
  await deleteCategory(db, userId, group.categoryId)
  return c.json({ ok: true }, 200, { 'Cache-Control': 'no-store' })
})

videosRoutes.post('/videos', requireUser, async (c) => {
  const input = parseJsonText(await c.req.raw.text(), createLibraryVideoSchema)
  const { groupId, videoId, title, ...meta } = input
  const video = await createVideo(getDb(c.env), c.get('userId')!, groupId, videoId, title, meta)
  if (!video) {
    throw new HttpError(400, 'bad_request', 'That video is already in this group.')
  }
  return c.json({ video }, 201, { 'Cache-Control': 'no-store' })
})

videosRoutes.put('/videos/:id', requireUser, async (c) => {
  const input = parseJsonText(await c.req.raw.text(), updateLibraryVideoSchema)
  if (input.title === undefined && input.groupId === undefined) {
    throw new HttpError(400, 'bad_request', 'Nothing to change.')
  }
  const db = getDb(c.env)
  const userId = c.get('userId')!
  const before = await getVideo(db, userId, c.req.param('id'))
  if (!before) throw notFound('That video no longer exists.')
  const video = await updateVideo(db, userId, c.req.param('id'), input)
  if (!video) throw notFound('That video no longer exists.')
  // Keep the library section in sync when the user-chosen name changes and
  // the video stays in the same group: sections are named after the video
  // (truncated to the 60-char section limit, like the client files them).
  let sectionRenamed = false
  if (input.title !== undefined && input.title.trim() !== before.title.trim()) {
    const group = await getGroup(db, userId, video.groupId)
    if (group && video.groupId === before.groupId) {
      const renamed = await renameSectionByName(
        db,
        userId,
        group.categoryId,
        before.title.slice(0, 60),
        input.title.trim().slice(0, 60),
      )
      sectionRenamed = renamed !== null
    }
  }
  return c.json({ video, sectionRenamed }, 200, { 'Cache-Control': 'no-store' })
})

videosRoutes.delete('/videos/:id', requireUser, async (c) => {
  const removed = await deleteVideo(getDb(c.env), c.get('userId')!, c.req.param('id'))
  if (!removed) throw notFound('That video no longer exists.')
  return c.json({ ok: true }, 200, { 'Cache-Control': 'no-store' })
})
