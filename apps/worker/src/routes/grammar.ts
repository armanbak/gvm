import { Hono } from 'hono'
import { saveGrammarInputSchema } from '@wortschatz/shared'
import { notFound } from '../lib/http'
import { readJson } from '../lib/parse'
import { requireUser } from '../middleware/guards'
import {
  createGrammar,
  deleteGrammar,
  getGrammar,
  listGrammar,
} from '../repositories/grammar'
import { getDb } from '../repositories/db'
import type { AppEnv } from '../types'

/** Saved grammar explanations: one user's tutor answers, newest first. */
export const grammarRoutes = new Hono<AppEnv>()

grammarRoutes.get('/', requireUser, async (c) => {
  const entries = await listGrammar(getDb(c.env), c.get('userId')!)
  return c.json({ entries }, 200, { 'Cache-Control': 'no-store' })
})

grammarRoutes.get('/:id', requireUser, async (c) => {
  const entry = await getGrammar(getDb(c.env), c.get('userId')!, c.req.param('id'))
  if (!entry) throw notFound('That saved explanation no longer exists.')
  return c.json({ entry }, 200, { 'Cache-Control': 'no-store' })
})

grammarRoutes.post('/', requireUser, async (c) => {
  const input = await readJson(c.req.raw, saveGrammarInputSchema)
  const entry = await createGrammar(getDb(c.env), c.get('userId')!, input)
  return c.json({ entry }, 201, { 'Cache-Control': 'no-store' })
})

grammarRoutes.delete('/:id', requireUser, async (c) => {
  const removed = await deleteGrammar(getDb(c.env), c.get('userId')!, c.req.param('id'))
  if (!removed) throw notFound('That saved explanation no longer exists.')
  return c.json({ ok: true }, 200, { 'Cache-Control': 'no-store' })
})
