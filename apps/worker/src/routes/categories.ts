import { Hono } from 'hono'
import { categoryInputSchema, categoryPatchSchema } from '@wortschatz/shared'
import { notFound } from '../lib/http'
import { readJson } from '../lib/parse'
import { requireUser } from '../middleware/guards'
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from '../repositories/categories'
import { getDb } from '../repositories/db'
import type { AppEnv } from '../types'

/** Category CRUD. Deleting a category keeps its words, it only drops folders. */
export const categoriesRoutes = new Hono<AppEnv>()

categoriesRoutes.get('/', requireUser, async (c) => {
  const categories = await listCategories(getDb(c.env), c.get('userId')!)
  return c.json({ categories }, 200, { 'Cache-Control': 'no-store' })
})

categoriesRoutes.post('/', requireUser, async (c) => {
  const input = await readJson(c.req.raw, categoryInputSchema)
  const category = await createCategory(getDb(c.env), c.get('userId')!, input)
  return c.json({ category }, 201, { 'Cache-Control': 'no-store' })
})

categoriesRoutes.put('/:id', requireUser, async (c) => {
  const patch = await readJson(c.req.raw, categoryPatchSchema)
  const category = await updateCategory(getDb(c.env), c.get('userId')!, c.req.param('id'), patch)
  if (!category) throw notFound('That category no longer exists.')
  return c.json({ category }, 200, { 'Cache-Control': 'no-store' })
})

categoriesRoutes.delete('/:id', requireUser, async (c) => {
  const removed = await deleteCategory(getDb(c.env), c.get('userId')!, c.req.param('id'))
  if (!removed) throw notFound('That category no longer exists.')
  return c.json({ ok: true }, 200, { 'Cache-Control': 'no-store' })
})
