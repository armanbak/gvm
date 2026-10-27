import { Hono } from 'hono'
import { videoCaptionsSchema, type VideoMetadata } from '@wortschatz/shared'
import { HttpError, notFound } from '../lib/http'
import { fetchPlaylistPage, fetchVideoCaptions } from '../lib/youtube'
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
  // Paginated + searchable: `?q=filter&limit=25&cursor=token`. Large playlists
  // walk at most a few continuation pages per request so the worker never
  // stalls; the client appends pages with "Load more".
  const q = (c.req.query('q') ?? '').trim().toLowerCase()
  const limit = Math.min(50, Math.max(1, Number(c.req.query('limit')) || 25))
  const cursor = c.req.query('cursor') || null
  try {
    const videos: {
      videoId: string
      title: string
      thumbnailUrl?: string
      channelId?: string | null
      channelTitle?: string
      durationText?: string | null
    }[] = []
    const seen = new Set<string>()
    let nextCursor: string | null = cursor
    let title: string | null = null
    let thumbnailUrl: string | null = null
    let channelId: string | null = null
    let channelTitle: string | null = null
    let videoCountText: string | null = null
    // Without a search, one page per request keeps "Load more" predictable.
    // With a search, scan a few pages to fill the page with matches.
    const maxFetches = q ? 4 : 1
    for (let round = 0; round < maxFetches; round += 1) {
      const page = await fetchPlaylistPage(playlistId, nextCursor)
      if (!title && page.title) title = page.title
      thumbnailUrl ??= page.thumbnailUrl
      channelId ??= page.channelId
      channelTitle ??= page.channelTitle
      videoCountText ??= page.videoCountText
      for (const video of page.videos) {
        if (seen.has(video.videoId)) continue
        seen.add(video.videoId)
        if (q && !video.title.toLowerCase().includes(q)) continue
        videos.push(video)
        if (videos.length >= limit) break
      }
      nextCursor = page.nextCursor
      if (videos.length >= limit || !nextCursor) break
    }
    return c.json(
      {
        playlistId,
        title,
        videos,
        nextCursor,
        thumbnailUrl,
        channelId,
        channelTitle,
        videoCountText,
      },
      200,
      { 'Cache-Control': 'no-store' },
    )
  } catch {
    throw new HttpError(
      502,
      'bad_gateway',
      'That playlist could not be read. Try its videos one by one.',
    )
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
      { videoId, title: cached.title, track: cached.track, meta: cached.meta, cached: true },
      200,
      { 'Cache-Control': 'no-store' },
    )
  }
  let title: string
  let track: {
    lang: string
    kind: 'manual' | 'asr'
    cues: { start: number; end: number; text: string }[]
  }
  let meta: VideoMetadata | null = null
  try {
    const fetched = await fetchVideoCaptions(videoId)
    title = fetched.title
    track = fetched.track
    meta = fetched.meta
  } catch (error) {
    throw captionsError(error)
  }
  await saveCaptions(db, videoId, title, track, meta)
  const parsed = videoCaptionsSchema.safeParse({ videoId, title, tracks: [track] })
  if (!parsed.success)
    throw new HttpError(502, 'bad_gateway', 'The subtitles came back unreadable.')
  return c.json({ videoId, title, track, meta, cached: false }, 200, {
    'Cache-Control': 'no-store',
  })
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
      'bot_check',
      'YouTube asked our servers for a sign-in check, so the subtitles stayed locked. Try again later, or paste the subtitles below.',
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
    return notFound(
      `That video cannot be played right now (${message.slice('unplayable:'.length)}).`,
    )
  }
  return new HttpError(
    502,
    'bad_gateway',
    'The subtitles could not be reached. Check the link and try again.',
  )
}
