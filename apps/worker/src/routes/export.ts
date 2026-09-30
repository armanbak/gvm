import { Hono } from 'hono'
import { exportQuerySchema } from '@wortschatz/shared'
import { readQueryObject } from '../lib/parse'
import { requireUser } from '../middleware/guards'
import { buildExport } from '../repositories/exportLibrary'
import { getDb } from '../repositories/db'
import type { AppEnv } from '../types'

/**
 * `GET /api/export` streams nothing but reads a page at a time, so a library of
 * any size fits inside one Worker invocation. The browser turns the JSON into a
 * `.json` or `.csv` download.
 */
export const exportRoutes = new Hono<AppEnv>()

exportRoutes.get('/', requireUser, async (c) => {
  const query = readQueryObject(new URL(c.req.url).searchParams, exportQuerySchema)
  const wrapper = await buildExport(getDb(c.env), c.get('userId')!, query)
  return c.json(wrapper, 200, { 'Cache-Control': 'no-store' })
})
