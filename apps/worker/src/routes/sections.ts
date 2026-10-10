import { Hono } from 'hono'
import { sectionInputSchema, sectionPatchSchema, sectionReorderSchema } from '@wortschatz/shared'
import { notFound } from '../lib/http'
import { readJson } from '../lib/parse'
import { requireUser } from '../middleware/guards'
import { getCategory } from '../repositories/categories'
import { getDb } from '../repositories/db'
import {
  createSection,
  deleteSection,
  listSections,
  reorderSections,
  updateSection,
} from '../repositories/sections'
import type { AppEnv } from '../types'

/** Section CRUD. A section only holds links, so deleting it never loses words. */
export const sectionsRoutes = new Hono<AppEnv>()

sectionsRoutes.get('/', requireUser, async (c) => {
  const sections = await listSections(getDb(c.env), c.get('userId')!)
  return c.json({ sections }, 200, { 'Cache-Control': 'no-store' })
})

sectionsRoutes.post('/', requireUser, async (c) => {
  const input = await readJson(c.req.raw, sectionInputSchema)
  const db = getDb(c.env)
  const userId = c.get('userId')!
  if (!(await getCategory(db, userId, input.categoryId))) {
    throw notFound('That category no longer exists.')
  }
  const section = await createSection(db, userId, input.categoryId, input.name)
  if (!section) throw notFound('That category no longer exists.')
  return c.json({ section }, 201, { 'Cache-Control': 'no-store' })
})

sectionsRoutes.put('/:id', requireUser, async (c) => {
  const patch = await readJson(c.req.raw, sectionPatchSchema)
  const db = getDb(c.env)
  const userId = c.get('userId')!
  if (patch.categoryId && !(await getCategory(db, userId, patch.categoryId))) {
    throw notFound('That category no longer exists.')
  }
  const section = await updateSection(db, userId, c.req.param('id'), patch)
  if (!section) throw notFound('That section no longer exists.')
  return c.json({ section }, 200, { 'Cache-Control': 'no-store' })
})

sectionsRoutes.post('/reorder', requireUser, async (c) => {
  const input = await readJson(c.req.raw, sectionReorderSchema)
  const sections = await reorderSections(
    getDb(c.env),
    c.get('userId')!,
    input.categoryId,
    input.sectionIds,
  )
  if (!sections) throw notFound('Those sections no longer exist.')
  return c.json({ sections }, 200, { 'Cache-Control': 'no-store' })
})

sectionsRoutes.delete('/:id', requireUser, async (c) => {
  const removed = await deleteSection(getDb(c.env), c.get('userId')!, c.req.param('id'))
  if (!removed) throw notFound('That section no longer exists.')
  return c.json({ ok: true }, 200, { 'Cache-Control': 'no-store' })
})
