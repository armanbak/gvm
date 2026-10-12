import { Hono } from 'hono'
import { videoCaptionsSchema } from '@wortschatz/shared'
import { HttpError, notFound } from '../lib/http'
import { fetchPlaylistVideos, fetchVideoCaptions } from '../lib/youtube'
import { getCachedCaptions, saveCaptions } from '../repositories/captions'
import { getDb } from '../repositories/db'
import { requireUser } from '../middleware/guards'
import type { AppEnv } from '../types'

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/
const PLAYLIST_ID_PATTERN = /^[A-Za-z0-9_-]{10,64}$/

/**
 * YouTube subtitles for the Watch tab: D1 cache first, Innertube fetch on a
 * miss, then stored for every user. German captions only — anything else is
 * a 404 naming the languages that do exist.
 */
export const captionsRoutes = new Hono<AppEnv>()

// Static segment first: `/:videoId` would otherwise swallow playlist calls.
captionsRoutes.get('/playlist/:playlistId', requireUser, async (c) => {
  const playlistId = c.req.param('playlistId')
  if (!PLAYLIST_ID_PATTERN.test(playlistId)) {
    throw new HttpError(400, 'bad_request', 'That is not a YouTube playlist link.')
  }
  try {
    const videos = await fetchPlaylistVideos(playlistId)
    return c.json({ playlistId, videos }, 200, { 'Cache-Control': 'no-store' })
  } catch {
    throw new HttpError(502, 'bad_gateway', 'That playlist could not be read. Try its videos one by one.')
  }
})

captionsRoutes.get('/:videoId', requireUser, async (c) => {
  const videoId = c.req.param('videoId')
  if (!VIDEO_ID_PATTERN.test(videoId)) {
    throw new HttpError(400, 'bad_request', 'That is not a YouTube video link.')
  }
  const db = getDb(c.env)
  const cached = await getCachedCaptions(db, videoId)
  if (cached) {
    return c.json(
      { videoId, title: cached.title, track: cached.track, cached: true },
      200,
      { 'Cache-Control': 'no-store' },
    )
  }
  let title: string
  let track: { lang: string; kind: 'manual' | 'asr'; cues: { start: number; end: number; text: string }[] }
  try {
    const fetched = await fetchVideoCaptions(videoId)
    title = fetched.title
    track = fetched.track
  } catch (error) {
    throw captionsError(error)
  }
  await saveCaptions(db, videoId, title, track)
  const parsed = videoCaptionsSchema.safeParse({ videoId, title, tracks: [track] })
  if (!parsed.success) throw new HttpError(502, 'bad_gateway', 'The subtitles came back unreadable.')
  return c.json({ videoId, title, track, cached: false }, 200, { 'Cache-Control': 'no-store' })
})

/** Maps youtube.ts failures onto user-facing errors. */
function captionsError(error: unknown): HttpError {
  const message = error instanceof Error ? error.message : ''
  if (message === 'private') {
    return notFound('That video is private or deleted.')
  }
  if (message === 'age-gate') {
    return notFound('That video is age-restricted — YouTube only shows it to signed-in viewers.')
  }
  if (message === 'embed-disabled') {
    return notFound('That video cannot be played or read outside YouTube itself.')
  }
  if (message === 'bot-check') {
    return new HttpError(
      502,
      'bad_gateway',
      'YouTube asked our servers for a sign-in check, so the subtitles stayed locked. Try again later, or upload the video with its subtitle file.',
    )
  }
  if (message.startsWith('no-german:')) {
    const have = message.slice('no-german:'.length) || 'none'
    return notFound(`That video has no German subtitles (available: ${have}). Try another video.`)
  }
  if (message === 'empty') {
    return new HttpError(502, 'bad_gateway', 'The subtitles came back empty. Try again later.')
  }
  if (message.startsWith('unplayable:')) {
    return notFound(`That video cannot be played right now (${message.slice('unplayable:'.length)}).`)
  }
  return new HttpError(502, 'bad_gateway', 'The subtitles could not be reached. Check the link and try again.')
}
