import { Hono } from 'hono'
import { csrfGuard } from '../middleware/guards'
import { sessionMiddleware } from '../middleware/session'
import { aiRoutes } from './ai'
import { backupRoutes } from './backup'
import { booksRoutes } from './books'
import { captionsRoutes } from './captions'
import { examsRoutes } from './exams'
import { exportRoutes } from './export'
import { grammarRoutes } from './grammar'
import { importRoutes } from './import'
import { categoriesRoutes } from './categories'
import { meRoutes } from './me'
import { playlistsRoutes } from './playlists'
import { readingTextsRoutes } from './readingTexts'
import { sectionsRoutes } from './sections'
import { syncRoutes } from './sync'
import { usersRoutes } from './users'
import { videosRoutes } from './videos'
import { wordsRoutes } from './words'
import { youtubeRoutes } from './youtube'
import type { AppEnv } from '../types'

/** Version 1 of the API. Route modules are mounted here as phases land. */
export const api = new Hono<AppEnv>()

api.use('*', csrfGuard)
api.use('*', sessionMiddleware)

api.get('/health', (c) =>
  c.json({ ok: true, service: 'wortschatz' }, 200, { 'Cache-Control': 'no-store' }),
)

api.route('/users', usersRoutes)
api.route('/me', meRoutes)
api.route('/categories', categoriesRoutes)
api.route('/sections', sectionsRoutes)
api.route('/words', wordsRoutes)
api.route('/sync', syncRoutes)
api.route('/ai', aiRoutes)
api.route('/captions', captionsRoutes)
api.route('/youtube', youtubeRoutes)
api.route('/videos', videosRoutes)
api.route('/playlists', playlistsRoutes)
api.route('/grammar', grammarRoutes)
api.route('/books', booksRoutes)
api.route('/exams', examsRoutes)
api.route('/reading-texts', readingTextsRoutes)
api.route('/backup', backupRoutes)
api.route('/export', exportRoutes)
api.route('/import', importRoutes)
