import { z } from 'zod'
import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { exportWrapperSchema, importCommitSchema, wordKey } from '@wortschatz/shared'
import { HttpError } from '../lib/http'
import { parseJsonText } from '../lib/parse'
import { requireUser } from '../middleware/guards'
import { commitImport, restoreImport } from '../repositories/importCommit'
import { getDb } from '../repositories/db'
import * as t from '../repositories/schema'
import type { AppEnv } from '../types'

/** Bodies this big are a paste bug, not a backup: reject before parsing them. */
const MAX_IMPORT_BYTES = 2_000_000

const restoreSchema = z.object({ backup: exportWrapperSchema })

async function readImport<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const text = await request.text()
  if (text.length > MAX_IMPORT_BYTES) {
    throw new HttpError(413, 'too_large', 'That file is larger than 2 MB.')
  }
  return parseJsonText(text, schema)
}

/**
 * The write side of importing. The review screen sends one commit for the whole
 * batch, so the client never has to unwind a half-finished import.
 */
export const importRoutes = new Hono<AppEnv>()

importRoutes.post('/commit', requireUser, async (c) => {
  const body = await readImport(c.req.raw, importCommitSchema)
  const result = await commitImport(getDb(c.env), c.get('userId')!, body)
  return c.json(result, 200, { 'Cache-Control': 'no-store' })
})

importRoutes.post('/restore', requireUser, async (c) => {
  const { backup } = await readImport(c.req.raw, restoreSchema)
  const result = await restoreImport(getDb(c.env), c.get('userId')!, backup)
  return c.json(result, 200, { 'Cache-Control': 'no-store' })
})

/** Keys of everything already in the library, so the review screen can flag clashes. */
importRoutes.get('/existing', requireUser, async (c) => {
  const rows = await getDb(c.env)
    .select({
      id: t.words.id,
      type: t.words.type,
      lemma: t.words.lemma,
      details: t.words.detailsJson,
    })
    .from(t.words)
    .where(eq(t.words.userId, c.get('userId')!))
  const words = rows.map((row) => ({
    id: row.id,
    key: wordKey({ type: row.type, lemma: row.lemma, details: JSON.parse(row.details) }),
    lemma: row.lemma,
  }))
  return c.json({ words }, 200, { 'Cache-Control': 'no-store' })
})
