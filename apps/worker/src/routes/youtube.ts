import { Hono, type Context } from 'hono'
import {
  STARTER_CHANNELS,
  YOUTUBE_CATEGORIES,
  followChannelSchema,
  watchHistorySchema,
  youtubeSearchFiltersSchema,
  youtubeSearchTypeSchema,
  type FollowedChannel,
  type YoutubeChannelPage,
  type YoutubeChannelSummary,
  type YoutubeHome,
  type YoutubeSearchFilters,
  type YoutubeSearchType,
  type YoutubeVideoSummary,
} from '@wortschatz/shared'
import { HttpError, notFound } from '../lib/http'
import { parseJsonText } from '../lib/parse'
import {
  fetchChannelPage,
  fetchChannelRss,
  fetchChannelSummary,
  fetchRelatedVideos,
  fetchSearchSuggestions,
  searchYoutube,
  starterChannel,
} from '../lib/youtubeBrowse'
import { requireUser } from '../middleware/guards'
import { getDb } from '../repositories/db'
import {
  clearHistory,
  deleteHistory,
  followChannel,
  getCachedJson,
  isFollowing,
  listFollowedChannels,
  listHistory,
  readCachedJson,
  setCachedJson,
  unfollowChannel,
  upsertHistory,
} from '../repositories/youtube'
import type { AppEnv } from '../types'

const CHANNEL_ID = /^UC[A-Za-z0-9_-]{20,30}$/
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
const FEED_TTL_MS = 15 * 60 * 1000
/** Beyond this age a stale channel feed is refreshed in the background. */
const FEED_STALE_MS = 24 * 60 * 60 * 1000
/**
 * A cold channel feed (never fetched, or older than a day) gets a short head
 * start before the response; whatever is still fetching keeps warming after it.
 * The home page therefore never waits on YouTube for more than this.
 */
const FEED_WAIT_MS = 2_000
const CHANNEL_TTL_MS = 30 * 60 * 1000
const RELATED_TTL_MS = 3 * 60 * 60 * 1000
const NO_STORE = { 'Cache-Control': 'no-store' }

/**
 * Let refresh work finish after the response. Workerd supplies an
 * ExecutionContext; the unit-test app does not, so fall back to the promise
 * itself (its errors are already handled by the caller).
 */
function inBackground(c: Context<AppEnv>, work: Promise<unknown>): void {
  try {
    c.executionCtx.waitUntil(work)
  } catch {
    void work
  }
}

function upstreamError(): HttpError {
  return new HttpError(
    502,
    'bad_gateway',
    'YouTube did not answer. Check the connection and try again.',
  )
}

function channelOrThrow(channelId: string): string {
  if (!CHANNEL_ID.test(channelId)) {
    throw new HttpError(400, 'bad_request', 'That is not a YouTube channel id.')
  }
  return channelId
}

function mergeChannel(
  input: {
    channelId: string
    title?: string
    handle?: string
    avatarUrl?: string
    bannerUrl?: string
    description?: string
    subscriberText?: string
    category?: YoutubeChannelSummary['category']
  },
  fallback: YoutubeChannelSummary | null,
): YoutubeChannelSummary {
  const starter = starterChannel(input.channelId)
  return {
    channelId: input.channelId,
    title: input.title ?? fallback?.title ?? starter?.title ?? input.channelId,
    handle: input.handle ?? fallback?.handle ?? starter?.handle ?? '',
    avatarUrl: input.avatarUrl ?? fallback?.avatarUrl ?? starter?.avatarUrl ?? '',
    bannerUrl: input.bannerUrl ?? fallback?.bannerUrl ?? starter?.bannerUrl ?? '',
    description: input.description ?? fallback?.description ?? starter?.description ?? '',
    subscriberText:
      input.subscriberText ?? fallback?.subscriberText ?? starter?.subscriberText ?? '',
    category: input.category ?? fallback?.category ?? starter?.category ?? 'other',
  }
}

/**
 * The public, account-free YouTube layer: search, channels, related shelves,
 * follows and resume history. Every route requires the app's own local user;
 * no Google credential ever exists here.
 */
export const youtubeRoutes = new Hono<AppEnv>()

youtubeRoutes.get('/home', requireUser, async (c) => {
  const db = getDb(c.env)
  const userId = c.get('userId')!
  const [history, followed] = await Promise.all([
    listHistory(db, userId, 20),
    listFollowedChannels(db, userId),
  ])
  // The reader can pick a subset of followed channels for the home feed.
  // Unknown ids are ignored, and an empty list means every channel.
  const requestedIds = new Set(
    (c.req.query('channels') ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter((id) => CHANNEL_ID.test(id)),
  )
  const feedChannels =
    requestedIds.size > 0
      ? followed.filter((channel) => requestedIds.has(channel.channelId))
      : followed
  const feedPages = await Promise.all(
    // One RSS request per selected channel, so a channel picked from a long
    // follow list is never cut off by the cap.
    feedChannels.slice(0, 24).map(async (channel) => {
      const key = `rss:${channel.channelId}`
      const cached = await readCachedJson<YoutubeVideoSummary[]>(db, key)
      if (cached && cached.ageMs <= FEED_TTL_MS) return cached.value
      // Past the TTL the cached feed still paints instantly; refresh it after
      // the response so home never waits on YouTube for an already-seen channel.
      const refresh = (async (): Promise<YoutubeVideoSummary[] | null> => {
        try {
          const videos = await fetchChannelRss({
            channelId: channel.channelId,
            title: channel.title,
            avatarUrl: channel.avatarUrl,
          })
          await setCachedJson(db, key, videos)
          return videos
        } catch {
          /* keep the stale copy instead of blanking the shelf */
          return null
        }
      })()
      if (cached && cached.ageMs <= FEED_STALE_MS) {
        inBackground(c, refresh)
        return cached.value
      }
      // No usable cache (or it is a day old): give YouTube a moment, then let
      // the refresh finish in the background and paint the next visit from it.
      const fresh = await Promise.race([
        refresh,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), FEED_WAIT_MS)),
      ])
      if (fresh) return fresh
      inBackground(c, refresh)
      return cached?.value ?? []
    }),
  )
  const byNewest = (a: YoutubeVideoSummary, b: YoutubeVideoSummary) =>
    (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')
  // One video per channel: the RSS page is already newest-first, so its first
  // entry is the latest upload.
  const feed = feedPages
    .map((videos) => videos[0])
    .filter((video): video is YoutubeVideoSummary => Boolean(video))
    .sort(byNewest)
  const followingIds = new Set(followed.map((channel) => channel.channelId))
  const discover = YOUTUBE_CATEGORIES.map((category) => ({
    category,
    channels: STARTER_CHANNELS.filter(
      (channel) => channel.category === category.id && !followingIds.has(channel.channelId),
    ),
  })).filter((shelf) => shelf.channels.length > 0)
  const home: YoutubeHome = {
    history,
    followed,
    feed,
    discover,
    starterTotal: STARTER_CHANNELS.length,
    followingCount: followed.length,
  }
  return c.json(home, 200, NO_STORE)
})

youtubeRoutes.get('/search', requireUser, async (c) => {
  const query = (c.req.query('q') ?? '').trim()
  if (!query) throw new HttpError(400, 'bad_request', 'Type something to search for.')
  if (query.length > 120) throw new HttpError(400, 'bad_request', 'That search is too long.')
  const parsedType = youtubeSearchTypeSchema.safeParse(c.req.query('type') ?? 'all')
  if (!parsedType.success) throw new HttpError(400, 'bad_request', 'Unknown search type.')
  const type: YoutubeSearchType = parsedType.data
  const parsedFilters = youtubeSearchFiltersSchema.safeParse({
    sort: c.req.query('sort') || undefined,
    uploaded: c.req.query('uploaded') || undefined,
    duration: c.req.query('duration') || undefined,
  })
  if (!parsedFilters.success) throw new HttpError(400, 'bad_request', 'Unknown search filter.')
  const filters: YoutubeSearchFilters = parsedFilters.data
  const cursor = c.req.query('cursor') || null
  if (cursor && cursor.length > 20_000) {
    throw new HttpError(400, 'bad_request', 'That search page is too old. Start again.')
  }
  try {
    const page = await searchYoutube(query, type, cursor, filters)
    return c.json(page, 200, { 'Cache-Control': 'private, max-age=30' })
  } catch {
    throw upstreamError()
  }
})

/**
 * Search autocomplete. Google's public suggest endpoint is the same one the
 * YouTube search box uses, and it needs no cookies or API key.
 */
youtubeRoutes.get('/suggest', requireUser, async (c) => {
  const query = (c.req.query('q') ?? '').trim()
  if (query.length < 2) {
    return c.json({ suggestions: [] }, 200, { 'Cache-Control': 'private, max-age=300' })
  }
  if (query.length > 120) throw new HttpError(400, 'bad_request', 'That search is too long.')
  try {
    const suggestions = await fetchSearchSuggestions(query)
    return c.json({ suggestions }, 200, { 'Cache-Control': 'private, max-age=300' })
  } catch {
    // Autocomplete is a convenience: a network hiccup must never block search.
    return c.json({ suggestions: [] }, 200, { 'Cache-Control': 'no-store' })
  }
})

youtubeRoutes.get('/channels', requireUser, async (c) => {
  const channels = await listFollowedChannels(getDb(c.env), c.get('userId')!)
  return c.json({ channels }, 200, NO_STORE)
})

/**
 * Turn a pasted channel URL, @handle or raw channel id into a channel summary.
 * Search is the resolver for handles: YouTube's public search with the channel
 * filter returns the canonical channel row without any account.
 */
youtubeRoutes.get('/resolve-channel', requireUser, async (c) => {
  const raw = (c.req.query('q') ?? '').trim()
  if (!raw) throw new HttpError(400, 'bad_request', 'Paste a channel link or @handle.')
  if (raw.length > 300) throw new HttpError(400, 'bad_request', 'That channel link is too long.')

  const idMatch = /UC[A-Za-z0-9_-]{20,30}/.exec(raw)
  if (idMatch) {
    const channelId = idMatch[0]
    const known = starterChannel(channelId)
    if (known) return c.json({ channel: known }, 200, NO_STORE)
    try {
      const fetched = await fetchChannelSummary(channelId)
      if (fetched) return c.json({ channel: fetched }, 200, NO_STORE)
    } catch {
      throw upstreamError()
    }
    throw notFound('That YouTube channel could not be found.')
  }

  const explicitHandle = /@|\/user\/|\/c\//i.test(raw)
  const handle = raw
    .replace(/^https?:\/\/(www\.)?youtube\.com\//i, '')
    .replace(/^(channel|c|user)\//i, '')
    .replace(/^\/+/, '')
    .replace(/^@/, '')
    .replace(/[/?#].*$/, '')
    .trim()
  if (!handle) throw new HttpError(400, 'bad_request', 'Paste a channel link or @handle.')
  try {
    const page = await searchYoutube(handle, 'channel', null)
    const channels = page.results.filter(
      (result): result is Extract<(typeof page.results)[number], { kind: 'channel' }> =>
        result.kind === 'channel',
    )
    const normalized = handle.toLowerCase()
    const exact = channels.find(
      (channel) => channel.handle.replace(/^\/?@/, '').trim().toLowerCase() === normalized,
    )
    // A pasted @handle must resolve to that exact channel. Plain names may
    // fall back to YouTube's best match, just like typing them into search.
    const channel = exact ?? (explicitHandle ? undefined : channels[0])
    if (!channel) throw notFound('No channel matched that handle. Try the exact channel URL.')
    return c.json({ channel }, 200, NO_STORE)
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw upstreamError()
  }
})

youtubeRoutes.post('/channels', requireUser, async (c) => {
  const input = parseJsonText(await c.req.raw.text(), followChannelSchema)
  const db = getDb(c.env)
  const userId = c.get('userId')!
  const known = starterChannel(input.channelId)
  let fetched: YoutubeChannelSummary | null = null
  // Search results carry the avatar and description, but not the banner or a
  // real subscriber count. Fetch the full public page once on follow so the
  // saved channel looks complete. If that request fails we still keep the
  // metadata the client already has.
  const needsFetch =
    !input.title ||
    !input.avatarUrl ||
    !input.description ||
    !input.bannerUrl ||
    !input.subscriberText
  if (!known && needsFetch) {
    try {
      fetched = await fetchChannelSummary(input.channelId)
    } catch {
      if (!input.title || !input.avatarUrl) throw upstreamError()
    }
    if (!fetched && (!input.title || !input.avatarUrl)) {
      throw notFound('That YouTube channel could not be found.')
    }
  }
  const channel = mergeChannel(input, fetched)
  const followed: FollowedChannel = await followChannel(db, userId, {
    channelId: channel.channelId,
    title: channel.title,
    handle: channel.handle,
    avatarUrl: channel.avatarUrl,
    bannerUrl: channel.bannerUrl,
    description: channel.description,
    subscriberText: channel.subscriberText,
    category: channel.category,
  })
  return c.json({ channel: followed }, 201, NO_STORE)
})

youtubeRoutes.post('/channels/follow-starter', requireUser, async (c) => {
  const db = getDb(c.env)
  const userId = c.get('userId')!
  for (const channel of STARTER_CHANNELS) {
    await followChannel(db, userId, {
      channelId: channel.channelId,
      title: channel.title,
      handle: channel.handle,
      avatarUrl: channel.avatarUrl,
      bannerUrl: channel.bannerUrl,
      description: channel.description,
      subscriberText: channel.subscriberText,
      category: channel.category,
    })
  }
  const channels = await listFollowedChannels(db, userId)
  return c.json({ channels, added: STARTER_CHANNELS.length }, 201, NO_STORE)
})

youtubeRoutes.delete('/channels/:channelId', requireUser, async (c) => {
  const channelId = channelOrThrow(c.req.param('channelId'))
  const removed = await unfollowChannel(getDb(c.env), c.get('userId')!, channelId)
  if (!removed) throw notFound('You are not following that channel.')
  return c.json({ ok: true }, 200, NO_STORE)
})

youtubeRoutes.get('/channel/:channelId', requireUser, async (c) => {
  const channelId = channelOrThrow(c.req.param('channelId'))
  const tab = c.req.query('tab') === 'playlists' ? 'playlists' : 'videos'
  const cursor = c.req.query('cursor') || null
  const db = getDb(c.env)
  const userId = c.get('userId')!
  const followed = await isFollowing(db, userId, channelId)
  if (cursor) {
    try {
      const page = await fetchChannelPage(channelId, tab, cursor)
      return c.json({ ...page, followed }, 200, NO_STORE)
    } catch {
      throw upstreamError()
    }
  }
  const key = `channel:${channelId}:${tab}`
  let page = await getCachedJson<Omit<YoutubeChannelPage, 'followed'>>(db, key, CHANNEL_TTL_MS)
  if (!page) {
    try {
      page = await fetchChannelPage(channelId, tab, null)
    } catch {
      throw upstreamError()
    }
    if (!page.channel) throw notFound('That YouTube channel could not be found.')
    await setCachedJson(db, key, page)
  }
  return c.json({ ...page, followed }, 200, NO_STORE)
})

youtubeRoutes.get('/related/:videoId', requireUser, async (c) => {
  const videoId = c.req.param('videoId')
  if (!VIDEO_ID.test(videoId)) {
    throw new HttpError(400, 'bad_request', 'That is not a YouTube video id.')
  }
  const db = getDb(c.env)
  const key = `related:${videoId}`
  let page = await getCachedJson<{ videos: YoutubeVideoSummary[] }>(db, key, RELATED_TTL_MS)
  if (!page) {
    try {
      page = await fetchRelatedVideos(videoId)
    } catch {
      throw upstreamError()
    }
    await setCachedJson(db, key, page)
  }
  return c.json({ videos: page.videos.filter((video) => video.videoId !== videoId) }, 200, {
    'Cache-Control': 'private, max-age=300',
  })
})

youtubeRoutes.get('/history', requireUser, async (c) => {
  const items = await listHistory(getDb(c.env), c.get('userId')!, 40)
  return c.json({ items }, 200, NO_STORE)
})

youtubeRoutes.post('/history', requireUser, async (c) => {
  const input = parseJsonText(await c.req.raw.text(), watchHistorySchema)
  const item = await upsertHistory(getDb(c.env), c.get('userId')!, input)
  return c.json({ item }, 200, NO_STORE)
})

youtubeRoutes.delete('/history/:videoId', requireUser, async (c) => {
  const videoId = c.req.param('videoId')
  if (!VIDEO_ID.test(videoId)) {
    throw new HttpError(400, 'bad_request', 'That is not a YouTube video id.')
  }
  const removed = await deleteHistory(getDb(c.env), c.get('userId')!, videoId)
  if (!removed) throw notFound('That video is not in your history.')
  return c.json({ ok: true }, 200, NO_STORE)
})

youtubeRoutes.delete('/history', requireUser, async (c) => {
  await clearHistory(getDb(c.env), c.get('userId')!)
  return c.json({ ok: true }, 200, NO_STORE)
})
