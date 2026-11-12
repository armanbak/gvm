import { Hono } from 'hono'
import { saveReadingTextInputSchema } from '@wortschatz/shared'
import { notFound } from '../lib/http'
import { readJson } from '../lib/parse'
import { requireUser } from '../middleware/guards'
import { getDb } from '../repositories/db'
import {
  createSavedReadingText,
  deleteSavedReadingText,
  getSavedReadingText,
  listSavedReadingTexts,
} from '../repositories/readingTexts'
import type { AppEnv } from '../types'

/** Saved AI reading texts and their per-text word sections. */
export const readingTextsRoutes = new Hono<AppEnv>()

readingTextsRoutes.get('/', requireUser, async (c) => {
  const saved = await listSavedReadingTexts(getDb(c.env), c.get('userId')!)
  return c.json({ saved }, 200, { 'Cache-Control': 'no-store' })
})

readingTextsRoutes.get('/:id', requireUser, async (c) => {
  const saved = await getSavedReadingText(getDb(c.env), c.get('userId')!, c.req.param('id'))
  if (!saved) throw notFound('That saved reading text no longer exists.')
  return c.json({ saved }, 200, { 'Cache-Control': 'no-store' })
})

readingTextsRoutes.post('/', requireUser, async (c) => {
  const input = await readJson(c.req.raw, saveReadingTextInputSchema)
  const saved = await createSavedReadingText(getDb(c.env), c.get('userId')!, input)
  return c.json({ saved }, 201, { 'Cache-Control': 'no-store' })
})

readingTextsRoutes.delete('/:id', requireUser, async (c) => {
  const removed = await deleteSavedReadingText(getDb(c.env), c.get('userId')!, c.req.param('id'))
  if (!removed) throw notFound('That saved reading text no longer exists.')
  return c.json({ ok: true }, 200, { 'Cache-Control': 'no-store' })
})
