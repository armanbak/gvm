import { Hono } from 'hono'
import { createWordSchema, listQuerySchema, wordActionSchema, wordSchema } from '@wortschatz/shared'
import { notFound } from '../lib/http'
import { readJson, readQueryObject } from '../lib/parse'
import { requireUser } from '../middleware/guards'
import { applyWordAction } from '../repositories/actions'
import { getDb } from '../repositories/db'
import { ownedCategoryIds } from '../repositories/categories'
import { ownedSectionIds } from '../repositories/sections'
import { createWord, deleteWord, updateWord } from '../repositories/wordWrite'
import { getWord, listWords } from '../repositories/words'
import type { AppEnv } from '../types'

/** Word CRUD, the Library list query and every bulk/section action. */
export const wordsRoutes = new Hono<AppEnv>()

wordsRoutes.get('/', requireUser, async (c) => {
  const query = readQueryObject(new URL(c.req.url).searchParams, listQuerySchema)
  const page = await listWords(getDb(c.env), c.get('userId')!, query)
  return c.json(page, 200, { 'Cache-Control': 'no-store' })
})

wordsRoutes.post('/', requireUser, async (c) => {
  const { word, sectionIds, categoryIds } = await readJson(c.req.raw, createWordSchema)
  const db = getDb(c.env)
  const userId = c.get('userId')!
  const owned = await ownedSectionIds(db, userId, sectionIds)
  if (owned.length !== sectionIds.length) throw notFound('One of those sections no longer exists.')
  const ownedCategories = await ownedCategoryIds(db, userId, categoryIds)
  if (ownedCategories.length !== categoryIds.length)
    throw notFound('One of those categories no longer exists.')
  const created = await createWord(db, userId, word, owned, ownedCategories)
  return c.json({ word: created }, 201, { 'Cache-Control': 'no-store' })
})

wordsRoutes.post('/actions', requireUser, async (c) => {
  const action = await readJson(c.req.raw, wordActionSchema)
  const result = await applyWordAction(getDb(c.env), c.get('userId')!, action)
  return c.json(result, 200, { 'Cache-Control': 'no-store' })
})

wordsRoutes.get('/:id', requireUser, async (c) => {
  const word = await getWord(getDb(c.env), c.get('userId')!, c.req.param('id'))
  if (!word) throw notFound('That word no longer exists.')
  return c.json({ word }, 200, { 'Cache-Control': 'no-store' })
})

wordsRoutes.put('/:id', requireUser, async (c) => {
  const word = await readJson(c.req.raw, wordSchema)
  const updated = await updateWord(getDb(c.env), c.get('userId')!, c.req.param('id'), word)
  if (!updated) throw notFound('That word no longer exists.')
  return c.json({ word: updated }, 200, { 'Cache-Control': 'no-store' })
})

wordsRoutes.delete('/:id', requireUser, async (c) => {
  const removed = await deleteWord(getDb(c.env), c.get('userId')!, c.req.param('id'))
  if (!removed) throw notFound('That word no longer exists.')
  return c.json({ ok: true }, 200, { 'Cache-Control': 'no-store' })
})
