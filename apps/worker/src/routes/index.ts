import { Hono } from 'hono'
import type { AppEnv } from '../types'

/** Version 1 of the API. Route modules are mounted here as phases land. */
export const api = new Hono<AppEnv>()

api.get('/health', (c) =>
  c.json({ ok: true, service: 'wortschatz' }, 200, { 'Cache-Control': 'no-store' }),
)
