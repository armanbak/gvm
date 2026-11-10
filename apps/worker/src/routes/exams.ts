import { Hono } from 'hono'
import { saveExamGuideInputSchema, saveExamPackInputSchema } from '@wortschatz/shared'
import { notFound } from '../lib/http'
import { readJson } from '../lib/parse'
import { requireUser } from '../middleware/guards'
import {
  createExamGuide,
  createExamPack,
  deleteExamGuide,
  deleteExamPack,
  getExamGuide,
  listExamGuides,
  listExamPacks,
} from '../repositories/exams'
import { getDb } from '../repositories/db'
import type { AppEnv } from '../types'

/** Saved AI exam guides and their practice packs, one user at a time. */
export const examsRoutes = new Hono<AppEnv>()

examsRoutes.get('/guides', requireUser, async (c) => {
  const guides = await listExamGuides(getDb(c.env), c.get('userId')!)
  return c.json({ guides }, 200, { 'Cache-Control': 'no-store' })
})

examsRoutes.get('/guides/:id', requireUser, async (c) => {
  const guide = await getExamGuide(getDb(c.env), c.get('userId')!, c.req.param('id'))
  if (!guide) throw notFound('That saved guide no longer exists.')
  return c.json({ guide }, 200, { 'Cache-Control': 'no-store' })
})

examsRoutes.post('/guides', requireUser, async (c) => {
  const input = await readJson(c.req.raw, saveExamGuideInputSchema)
  const guide = await createExamGuide(getDb(c.env), c.get('userId')!, input)
  return c.json({ guide }, 201, { 'Cache-Control': 'no-store' })
})

examsRoutes.delete('/guides/:id', requireUser, async (c) => {
  const removed = await deleteExamGuide(getDb(c.env), c.get('userId')!, c.req.param('id'))
  if (!removed) throw notFound('That saved guide no longer exists.')
  return c.json({ ok: true }, 200, { 'Cache-Control': 'no-store' })
})

examsRoutes.get('/packs', requireUser, async (c) => {
  const packs = await listExamPacks(getDb(c.env), c.get('userId')!)
  return c.json({ packs }, 200, { 'Cache-Control': 'no-store' })
})

examsRoutes.post('/packs', requireUser, async (c) => {
  const input = await readJson(c.req.raw, saveExamPackInputSchema)
  const db = getDb(c.env)
  const userId = c.get('userId')!
  if (input.guideId && !(await getExamGuide(db, userId, input.guideId))) {
    throw notFound('That saved guide no longer exists.')
  }
  const pack = await createExamPack(db, userId, input)
  return c.json({ pack }, 201, { 'Cache-Control': 'no-store' })
})

examsRoutes.delete('/packs/:id', requireUser, async (c) => {
  const removed = await deleteExamPack(getDb(c.env), c.get('userId')!, c.req.param('id'))
  if (!removed) throw notFound('That saved pack no longer exists.')
  return c.json({ ok: true }, 200, { 'Cache-Control': 'no-store' })
})
