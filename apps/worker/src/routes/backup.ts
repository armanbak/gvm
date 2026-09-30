import { Hono } from 'hono'
import { backupImportSchema, wordsToCsv } from '@wortschatz/shared'
import { readJson } from '../lib/parse'
import { requireUser } from '../middleware/guards'
import { exportBackup, importBackup } from '../repositories/backup'
import { getDb } from '../repositories/db'
import type { AppEnv } from '../types'

/**
 * Backup in and out. The CSV and JSON endpoints are plain GETs so the Import
 * page can offer them as ordinary download links — no blob plumbing, no JS.
 */
export const backupRoutes = new Hono<AppEnv>()

backupRoutes.get('/', requireUser, async (c) => {
  const backup = await exportBackup(getDb(c.env), c.get('userId')!)
  return c.json(backup, 200, { 'Cache-Control': 'no-store' })
})

backupRoutes.get('/csv', requireUser, async (c) => {
  const backup = await exportBackup(getDb(c.env), c.get('userId')!)
  return c.text(wordsToCsv(backup.words), 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="wortschatz-words.csv"',
    'Cache-Control': 'no-store',
  })
})

backupRoutes.post('/', requireUser, async (c) => {
  const { backup, mode } = await readJson(c.req.raw, backupImportSchema)
  const counts = await importBackup(getDb(c.env), c.get('userId')!, backup, mode)
  return c.json(counts, 200, { 'Cache-Control': 'no-store' })
})
