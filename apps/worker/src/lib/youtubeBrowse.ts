/**
 * Anonymous YouTube browsing through the public WEB Innertube client.
 *
 * The ANDROID client in ./youtube.ts is the reliable path for playability and
 * caption tracks. Browsing (search, channels, related shelves, RSS feeds) is
 * different: the WEB client returns rich lockups with real thumbnails, and it
 * needs no cookies or Google account. Parsers below are deliberately tolerant
 * of YouTube's nested renderer shapes and are unit-tested with small fixtures.
 */
import {
  STARTER_CHANNELS,
  type StarterChannel,
  type VideoMetadata,
  type YoutubeChannelPage,
  type YoutubeChannelSummary,
  type YoutubePlaylistSummary,
  type YoutubeRelatedPage,
  type YoutubeSearchDuration,
  type YoutubeSearchFilters,
  type YoutubeSearchPage,
  type YoutubeSearchResult,
  type YoutubeSearchSort,
  type YoutubeSearchType,
  type YoutubeSearchUpload,
  type YoutubeVideoSummary,
} from '@wortschatz/shared'

const INNERTUBE_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8'
const WEB_CLIENT = { clientName: 'WEB', clientVersion: '2.20251020.01.00' }
const WEB_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36'
const TIMEOUT_MS = 15_000
/**
 * RSS feeds feed the home shelf and are fetched one per channel in parallel.
 * A slow feed must not hold the whole home page for the general timeout.
 */
const RSS_TIMEOUT_MS = 5_000

/** Stable public tab params (verified November 2025). */
const CHANNEL_TAB_PARAMS = {
  videos: 'EgZ2aWRlb3PyBgQKAjoA',
  playlists: 'EglwbGF5bGlzdHPyBgoKCEIGCgIQaCIA',
} as const

/**
 * YouTube's search filters are a tiny protobuf. The UI sends named filters;
 * this encodes the same bytes the web client puts into the `params` field:
 *
 *   field 1 = sort (rating=1, date=2, views=3)
 *   field 2 = nested filters
 *     field 1 = upload date (hour=1, today=2, week=3, month=4, year=5)
 *     field 2 = result type (video=1, channel=2, playlist=3)
 *     field 3 = duration (short=1, medium=2, long=3)
 *     field 8 = live-only flag
 */
const SEARCH_SORT_VALUE: Record<Exclude<YoutubeSearchSort, 'relevance'>, number> = {
  rating: 1,
  date: 2,
  views: 3,
}

const SEARCH_UPLOAD_VALUE: Record<Exclude<YoutubeSearchUpload, 'any'>, number> = {
  hour: 1,
  today: 2,
  week: 3,
  month: 4,
  year: 5,
}

const SEARCH_TYPE_VALUE: Record<Exclude<YoutubeSearchType, 'all' | 'live'>, number> = {
  video: 1,
  channel: 2,
  playlist: 3,
}

const SEARCH_DURATION_VALUE: Record<Exclude<YoutubeSearchDuration, 'any'>, number> = {
  short: 1,
  medium: 2,
  long: 3,
}

function encodeVarint(value: number): number[] {
  const bytes: number[] = []
  let remaining = value
  while (remaining > 0x7f) {
    bytes.push((remaining & 0x7f) | 0x80)
    remaining >>>= 7
  }
  bytes.push(remaining)
  return bytes
}

function encodeVarintField(field: number, value: number): number[] {
  return [...encodeVarint((field << 3) | 0), ...encodeVarint(value)]
}

function encodeMessageField(field: number, payload: number[]): number[] {
  return [...encodeVarint((field << 3) | 2), ...encodeVarint(payload.length), ...payload]
}

function bytesToBase64(bytes: number[]): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** Build the `params` value for a public search request, or null for no filters. */
export function buildSearchParams(
  type: YoutubeSearchType,
  filters: YoutubeSearchFilters = {},
): string | null {
  const nested: number[] = []

  if (filters.uploaded && filters.uploaded !== 'any') {
    nested.push(...encodeVarintField(1, SEARCH_UPLOAD_VALUE[filters.uploaded]))
  }
  if (type === 'live') {
    nested.push(...encodeVarintField(8, 1))
  } else if (type !== 'all') {
    nested.push(...encodeVarintField(2, SEARCH_TYPE_VALUE[type]))
  }
  if (filters.duration && filters.duration !== 'any') {
    nested.push(...encodeVarintField(3, SEARCH_DURATION_VALUE[filters.duration]))
  }

  const outer: number[] = []
  if (filters.sort && filters.sort !== 'relevance') {
    outer.push(...encodeVarintField(1, SEARCH_SORT_VALUE[filters.sort]))
  }
  if (nested.length > 0) outer.push(...encodeMessageField(2, nested))

  return outer.length > 0 ? bytesToBase64(outer) : null
}

type JsonObject = Record<string, unknown>

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Calls `visit` for every object in the tree, depth-first, in document order. */
function walk(value: unknown, visit: (node: JsonObject) => void): void {
  if (Array.isArray(value)) {
    for (const item of value) walk(item, visit)
    return
  }
  if (!isObject(value)) return
  visit(value)
  for (const child of Object.values(value)) walk(child, visit)
}

function findFirst(root: unknown, key: string): unknown {
  let found: unknown = null
  walk(root, (node) => {
    if (found === null && key in node) found = node[key]
  })
  return found
}

function textOf(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    return value.map(textOf).filter(Boolean).join('')
  }
  if (!isObject(value)) return ''
  if (typeof value.simpleText === 'string') return value.simpleText
  if (Array.isArray(value.runs)) return value.runs.map((run) => textOf(run)).join('')
  if (typeof value.content === 'string') return value.content
  if (typeof value.text === 'string') return value.text
  return ''
}

function imageUrls(value: unknown): string[] {
  const urls: string[] = []
  const seen = new Set<string>()
  const push = (candidate: unknown) => {
    if (typeof candidate === 'string' && candidate && !seen.has(candidate)) {
      seen.add(candidate)
      urls.push(candidate)
    }
  }
  const collect = (node: unknown, depth: number): void => {
    if (depth > 10) return
    if (Array.isArray(node)) {
      for (const item of node) collect(item, depth + 1)
      return
    }
    if (!isObject(node)) return
    if (Array.isArray(node.sources)) {
      for (const source of node.sources) {
        if (isObject(source)) push(source.url)
        else push(source)
      }
    }
    if (Array.isArray(node.thumbnails)) {
      for (const thumbnail of node.thumbnails) {
        if (isObject(thumbnail)) push(thumbnail.url)
        else push(thumbnail)
      }
    }
    for (const child of Object.values(node)) collect(child, depth + 1)
  }
  collect(value, 0)
  return urls
}

function normalizeImage(url: string | null | undefined): string {
  if (!url) return ''
  if (url.startsWith('//')) return `https:${url}`
  return url.replace(/^http:\/\//, 'https://')
}

function largestImage(value: unknown): string {
  const urls = imageUrls(value)
  return normalizeImage(urls[urls.length - 1] ?? urls[0])
}

function imageFromNode(value: unknown): string {
  // Works for both `{ sources: [...] }` and `{ thumbnails: [...] }` shapes.
  return largestImage(value)
}

export function videoThumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
}

function browseIdFrom(value: unknown): string | null {
  let id: string | null = null
  walk(value, (node) => {
    if (id) return
    const endpoint = node.browseEndpoint
    if (isObject(endpoint) && typeof endpoint.browseId === 'string') id = endpoint.browseId
  })
  return id
}

function canonicalBaseUrlFrom(value: unknown): string | null {
  let url: string | null = null
  walk(value, (node) => {
    if (url) return
    const endpoint = node.browseEndpoint
    if (isObject(endpoint) && typeof endpoint.canonicalBaseUrl === 'string') {
      url = endpoint.canonicalBaseUrl
    }
  })
  return url
}

function parseDurationSeconds(text: string | null): number | null {
  if (!text) return null
  const parts = text.trim().split(':').map(Number)
  if (parts.some((part) => !Number.isFinite(part))) return null
  let seconds = 0
  for (const part of parts) seconds = seconds * 60 + part
  return Math.round(seconds)
}

export function formatDuration(seconds: number | null): string | null {
  if (!seconds || seconds <= 0) return null
  const total = Math.round(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  if (hours > 0)
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
  return `${minutes}:${String(rest).padStart(2, '0')}`
}

export function formatViewCount(count: number | null): string | null {
  if (count === null || count <= 0) return null
  if (count >= 1_000_000) {
    const value = (count / 1_000_000).toFixed(1).replace('.', ',').replace(',0', '')
    return `${value} Mio. Aufrufe`
  }
  if (count >= 1_000) {
    const value = Math.round(count / 1_000)
    return `${value.toLocaleString('de-DE')} Tsd. Aufrufe`
  }
  return `${count.toLocaleString('de-DE')} Aufrufe`
}

function continuationToken(root: unknown): string | null {
  let token: string | null = null
  walk(root, (node) => {
    if (token) return
    const command = node.continuationCommand
    if (isObject(command) && typeof command.token === 'string' && command.token)
      token = command.token
  })
  return token
}

/* --------------------------------------------------------------- primitives */

function parseVideoRenderer(renderer: JsonObject): YoutubeVideoSummary | null {
  const videoId = typeof renderer.videoId === 'string' ? renderer.videoId : ''
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return null
  const owner = renderer.ownerText ?? renderer.longBylineText
  const ownerRun = isObject(owner) && Array.isArray(owner.runs) ? owner.runs[0] : undefined
  const channelTitle = isObject(ownerRun) ? textOf(ownerRun) : ''
  const durationText = isObject(renderer.lengthText) ? textOf(renderer.lengthText) : null
  const viewCountText = isObject(renderer.viewCountText) ? textOf(renderer.viewCountText) : null
  const publishedText = isObject(renderer.publishedTimeText)
    ? textOf(renderer.publishedTimeText)
    : null
  const avatarNode = findFirst(renderer, 'channelThumbnailWithLinkRenderer')
  return {
    videoId,
    title: textOf(renderer.title).slice(0, 300) || videoId,
    channelId: browseIdFrom(owner),
    channelTitle,
    channelAvatarUrl: avatarNode ? imageFromNode(avatarNode) || null : null,
    thumbnailUrl: videoThumbnail(videoId),
    durationText,
    durationSeconds: parseDurationSeconds(durationText),
    viewCountText: viewCountText || null,
    publishedText: publishedText || null,
    publishedAt: null,
  }
}

function parseChannelRenderer(renderer: JsonObject): YoutubeChannelSummary | null {
  const channelId =
    typeof renderer.channelId === 'string' ? renderer.channelId : browseIdFrom(renderer)
  if (!channelId || !/^UC[A-Za-z0-9_-]{20,30}$/.test(channelId)) return null
  const title = textOf(renderer.title).slice(0, 300)
  const avatar = imageFromNode(renderer.thumbnail) || imageFromNode(renderer.channelThumbnail)
  // Channel search cards sometimes put the handle into the subscriber/video
  // count slots. Only accept text that actually describes subscribers.
  const videoCountText = textOf(renderer.videoCountText)
  const subscriberCountText = textOf(renderer.subscriberCountText)
  const subscriberText = /Abonnenten|subscribers|Abonnent/i.test(subscriberCountText)
    ? subscriberCountText
    : /Abonnenten|subscribers|Abonnent/i.test(videoCountText)
      ? videoCountText
      : ''
  const handle = canonicalBaseUrlFrom(renderer) ?? ''
  const starter = STARTER_CHANNELS.find((channel) => channel.channelId === channelId)
  return {
    channelId,
    title: title || starter?.title || channelId,
    handle,
    avatarUrl: avatar || starter?.avatarUrl || '',
    bannerUrl: '',
    description: textOf(renderer.descriptionSnippet).slice(0, 2000),
    subscriberText,
    category: starter?.category ?? 'other',
  }
}

interface LockupMetadata {
  title: string
  rows: { text: string; channelId: string | null; hasBrowse: boolean }[]
  avatarUrl: string | null
}

function readLockupMetadata(lockup: JsonObject): LockupMetadata {
  const metadata = lockup.metadata
  const viewModel = isObject(metadata) ? metadata.lockupMetadataViewModel : undefined
  const title = isObject(viewModel) ? textOf(viewModel.title).slice(0, 300) : ''
  const rows: LockupMetadata['rows'] = []
  if (isObject(viewModel) && isObject(viewModel.metadata)) {
    const content = viewModel.metadata.contentMetadataViewModel
    if (isObject(content) && Array.isArray(content.metadataRows)) {
      for (const row of content.metadataRows) {
        if (!isObject(row) || !Array.isArray(row.metadataParts)) continue
        for (const part of row.metadataParts) {
          if (!isObject(part)) continue
          const text = textOf(part.text).trim()
          if (!text) continue
          rows.push({
            text,
            channelId: browseIdFrom(part),
            hasBrowse: browseIdFrom(part) !== null,
          })
        }
      }
    }
  }
  const avatar = isObject(viewModel)
    ? findFirst(viewModel.metadata, 'decoratedAvatarViewModel')
    : null
  return { title, rows, avatarUrl: avatar ? imageFromNode(avatar) || null : null }
}

const VIEW_RE = /Aufrufe|views|Mal angesehen/i
const DATE_RE =
  /vor |ago|Premiere|gestreamt|Streamed|Stunde|hour|Tag|day|Woche|week|Monat|month|Jahr|year/i

function parseLockupVideo(
  lockup: JsonObject,
  context?: Partial<YoutubeVideoSummary>,
): YoutubeVideoSummary | null {
  const contentId = typeof lockup.contentId === 'string' ? lockup.contentId : ''
  if (!/^[A-Za-z0-9_-]{11}$/.test(contentId)) return null
  const meta = readLockupMetadata(lockup)
  const channelPart = meta.rows.find((row) => row.hasBrowse)
  const view = meta.rows.find((row) => VIEW_RE.test(row.text))
  const date = meta.rows.find((row) => DATE_RE.test(row.text))
  const durationText =
    textOf(findFirst(lockup, 'thumbnailBadgeViewModel')) ||
    textOf(findFirst(lockup, 'thumbnailOverlayTimeStatusRenderer')) ||
    null
  return {
    videoId: contentId,
    title: meta.title || context?.title || contentId,
    channelId: channelPart?.channelId ?? context?.channelId ?? null,
    channelTitle: channelPart?.text ?? context?.channelTitle ?? '',
    channelAvatarUrl: meta.avatarUrl ?? context?.channelAvatarUrl ?? null,
    thumbnailUrl: videoThumbnail(contentId),
    durationText: durationText || null,
    durationSeconds: parseDurationSeconds(durationText),
    viewCountText: view?.text ?? null,
    publishedText: date?.text ?? null,
    publishedAt: null,
  }
}

function parseLockupPlaylist(
  lockup: JsonObject,
  context?: Partial<YoutubePlaylistSummary>,
): YoutubePlaylistSummary | null {
  const playlistId = typeof lockup.contentId === 'string' ? lockup.contentId : ''
  if (!playlistId || playlistId.length < 10) return null
  const meta = readLockupMetadata(lockup)
  const channelPart = meta.rows.find((row) => row.hasBrowse)
  const count = meta.rows.find((row) => /Videos|Folgen|Episodes|Titel/i.test(row.text))
  const image = findFirst(lockup, 'collectionThumbnailViewModel') ?? lockup.contentImage
  return {
    playlistId,
    title: meta.title || context?.title || 'Playlist',
    thumbnailUrl: imageFromNode(image) || context?.thumbnailUrl || null,
    channelId: channelPart?.channelId ?? context?.channelId ?? null,
    channelTitle: channelPart?.text ?? context?.channelTitle ?? '',
    channelAvatarUrl: meta.avatarUrl ?? context?.channelAvatarUrl ?? null,
    videoCountText: count?.text ?? null,
  }
}

/* -------------------------------------------------------------- public APIs */

export function parseSearchPayload(data: unknown): {
  results: YoutubeSearchResult[]
  nextCursor: string | null
} {
  const results: YoutubeSearchResult[] = []
  const seen = new Set<string>()
  walk(data, (node) => {
    if (node.videoRenderer) {
      const video = parseVideoRenderer(node.videoRenderer as JsonObject)
      if (video && !seen.has(`video:${video.videoId}`)) {
        seen.add(`video:${video.videoId}`)
        results.push({ kind: 'video', ...video })
      }
      return
    }
    if (node.channelRenderer) {
      const channel = parseChannelRenderer(node.channelRenderer as JsonObject)
      if (channel && !seen.has(`channel:${channel.channelId}`)) {
        seen.add(`channel:${channel.channelId}`)
        results.push({ kind: 'channel', ...channel })
      }
      return
    }
    if (node.lockupViewModel) {
      const lockup = node.lockupViewModel as JsonObject
      const type = typeof lockup.contentType === 'string' ? lockup.contentType : ''
      if (type.includes('PLAYLIST')) {
        const playlist = parseLockupPlaylist(lockup)
        if (playlist && !seen.has(`playlist:${playlist.playlistId}`)) {
          seen.add(`playlist:${playlist.playlistId}`)
          results.push({ kind: 'playlist', ...playlist })
        }
      } else if (type.includes('VIDEO')) {
        const video = parseLockupVideo(lockup)
        if (video && !seen.has(`video:${video.videoId}`)) {
          seen.add(`video:${video.videoId}`)
          results.push({ kind: 'video', ...video })
        }
      }
    }
  })
  return { results: results.slice(0, 40), nextCursor: continuationToken(data) }
}

export function parseChannelSummary(data: unknown): YoutubeChannelSummary | null {
  const meta = findFirst(data, 'channelMetadataRenderer')
  const header = findFirst(data, 'pageHeaderViewModel')
  if (!isObject(meta) && !isObject(header)) return null
  const channelId =
    (isObject(meta) && typeof meta.externalId === 'string' && meta.externalId) ||
    (isObject(header) && typeof header.channelId === 'string' && header.channelId) ||
    ''
  if (!channelId) return null
  const starter = STARTER_CHANNELS.find((channel) => channel.channelId === channelId)
  const headerImage = isObject(header) ? findFirst(header, 'decoratedAvatarViewModel') : null
  const headerBanner = isObject(header) ? findFirst(header, 'imageBannerViewModel') : null
  const avatar =
    (isObject(meta) ? imageFromNode(meta.avatar) : '') ||
    (headerImage ? imageFromNode(headerImage) : '') ||
    starter?.avatarUrl ||
    ''
  const banner =
    (isObject(meta) ? imageFromNode(meta.banner) : '') ||
    (headerBanner ? imageFromNode(headerBanner) : '') ||
    starter?.bannerUrl ||
    ''
  const vanity =
    (isObject(meta) && typeof meta.vanityChannelUrl === 'string' && meta.vanityChannelUrl) || ''
  const handle = vanity
    ? vanity.replace(/^https?:\/\/(www\.)?youtube\.com/, '')
    : (isObject(header) ? canonicalBaseUrlFrom(header) : null) || ''
  const description =
    (isObject(meta) && typeof meta.description === 'string' && meta.description) ||
    starter?.description ||
    ''
  let subscriberText = starter?.subscriberText ?? ''
  const headerMeta = isObject(header) ? header.metadata : null
  if (isObject(headerMeta)) {
    walk(headerMeta, (node) => {
      if (isObject(node.text)) {
        const content = node.text.content
        if (typeof content === 'string' && /Abonnenten|subscribers/i.test(content)) {
          subscriberText = content
        }
      }
    })
  }
  return {
    channelId,
    title:
      (isObject(meta) && typeof meta.title === 'string' && meta.title) ||
      starter?.title ||
      channelId,
    handle,
    avatarUrl: avatar,
    bannerUrl: banner,
    description: description.slice(0, 2000),
    subscriberText,
    category: starter?.category ?? 'other',
  }
}

export function parseChannelPayload(
  data: unknown,
  tab: 'videos' | 'playlists',
): Omit<YoutubeChannelPage, 'followed'> {
  const channel = parseChannelSummary(data)
  const videos: YoutubeVideoSummary[] = []
  const playlists: YoutubePlaylistSummary[] = []
  const seenVideos = new Set<string>()
  const seenPlaylists = new Set<string>()
  const context = channel
    ? {
        channelId: channel.channelId,
        channelTitle: channel.title,
        channelAvatarUrl: channel.avatarUrl,
      }
    : undefined
  walk(data, (node) => {
    if (node.videoRenderer) {
      const video = parseVideoRenderer(node.videoRenderer as JsonObject)
      if (video && !seenVideos.has(video.videoId)) {
        seenVideos.add(video.videoId)
        videos.push(video)
      }
      return
    }
    if (node.lockupViewModel) {
      const lockup = node.lockupViewModel as JsonObject
      const type = typeof lockup.contentType === 'string' ? lockup.contentType : ''
      if (type.includes('PLAYLIST')) {
        const playlist = parseLockupPlaylist(lockup)
        if (playlist && !seenPlaylists.has(playlist.playlistId)) {
          seenPlaylists.add(playlist.playlistId)
          playlists.push(playlist)
        }
      } else if (type.includes('VIDEO')) {
        const video = parseLockupVideo(lockup, context)
        if (video && !seenVideos.has(video.videoId)) {
          seenVideos.add(video.videoId)
          videos.push(video)
        }
      }
    }
  })
  return {
    channel,
    tab,
    videos: videos.slice(0, 40),
    playlists: playlists.slice(0, 24),
    nextCursor: continuationToken(data),
  }
}

export function parseRelatedPayload(data: unknown): YoutubeRelatedPage {
  const videos: YoutubeVideoSummary[] = []
  const seen = new Set<string>()
  walk(data, (node) => {
    if (!node.lockupViewModel) return
    const lockup = node.lockupViewModel as JsonObject
    const type = typeof lockup.contentType === 'string' ? lockup.contentType : ''
    if (!type.includes('VIDEO')) return
    const video = parseLockupVideo(lockup)
    if (video && !seen.has(video.videoId)) {
      seen.add(video.videoId)
      videos.push(video)
    }
  })
  return { videos: videos.slice(0, 30) }
}

/* ------------------------------------------------------------------- fetches */

async function postWeb(
  endpoint: 'search' | 'browse' | 'next',
  payload: Record<string, unknown>,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetchImpl(
      `https://www.youtube.com/youtubei/v1/${endpoint}?key=${INNERTUBE_KEY}&prettyPrint=false`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': WEB_UA,
          origin: 'https://www.youtube.com',
          referer: 'https://www.youtube.com/',
          'x-youtube-client-name': '1',
          'x-youtube-client-version': WEB_CLIENT.clientVersion,
        },
        body: JSON.stringify({
          context: { client: { ...WEB_CLIENT, hl: 'de', gl: 'DE' } },
          ...payload,
        }),
        signal: controller.signal,
      },
    )
    if (!response.ok) throw new Error(`upstream:${response.status}`)
    return (await response.json()) as unknown
  } catch {
    throw new Error('unreachable')
  } finally {
    clearTimeout(timer)
  }
}

export async function searchYoutube(
  query: string,
  type: YoutubeSearchType,
  cursor: string | null,
  filters: YoutubeSearchFilters = {},
  fetchImpl: typeof fetch = fetch,
): Promise<YoutubeSearchPage> {
  const params = cursor ? null : buildSearchParams(type, filters)
  const payload: Record<string, unknown> = cursor
    ? { continuation: cursor }
    : {
        query: query.slice(0, 120),
        ...(params ? { params } : {}),
      }
  return parseSearchPayload(await postWeb('search', payload, fetchImpl))
}

/** Parse Google's YouTube autocomplete payload: `["term",["a","b"],…]`. */
export function parseSearchSuggestions(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed) || !Array.isArray(parsed[1])) return []
    return parsed[1]
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 8)
  } catch {
    return []
  }
}

/** Fetch public search suggestions without a Google account or cookies. */
export async function fetchSearchSuggestions(
  query: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5_000)
  try {
    const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=de&gl=de&q=${encodeURIComponent(
      query.slice(0, 120),
    )}`
    const response = await fetchImpl(url, {
      headers: {
        'User-Agent': WEB_UA,
        Accept: 'application/json,text/plain,*/*',
        'Accept-Language': 'de-DE,de;q=0.9',
      },
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`upstream:${response.status}`)
    return parseSearchSuggestions(await response.text())
  } catch {
    throw new Error('unreachable')
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchChannelPage(
  channelId: string,
  tab: 'videos' | 'playlists',
  cursor: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<Omit<YoutubeChannelPage, 'followed'>> {
  const payload: Record<string, unknown> = cursor
    ? { continuation: cursor }
    : { browseId: channelId, params: CHANNEL_TAB_PARAMS[tab] }
  return parseChannelPayload(await postWeb('browse', payload, fetchImpl), tab)
}

export async function fetchChannelSummary(
  channelId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<YoutubeChannelSummary | null> {
  const page = await fetchChannelPage(channelId, 'videos', null, fetchImpl)
  return page.channel
}

export async function fetchRelatedVideos(
  videoId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<YoutubeRelatedPage> {
  return parseRelatedPayload(await postWeb('next', { videoId }, fetchImpl))
}

export function parseRssFeed(
  xml: string,
  fallback: Pick<YoutubeChannelSummary, 'channelId' | 'title' | 'avatarUrl'>,
): YoutubeVideoSummary[] {
  const decode = (text: string) =>
    text
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
  const author = /<author>[\s\S]*?<name>([\s\S]*?)<\/name>/.exec(xml)?.[1]
  const channelTitle = author ? decode(author).trim() : fallback.title
  const entries: YoutubeVideoSummary[] = []
  const entryRe = /<entry>([\s\S]*?)<\/entry>/g
  let match: RegExpExecArray | null
  while ((match = entryRe.exec(xml)) !== null) {
    const body = match[1] ?? ''
    const videoId = /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(body)?.[1]?.trim() ?? ''
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) continue
    const rawTitle = /<title>([\s\S]*?)<\/title>/.exec(body)?.[1] ?? videoId
    const publishedAt = /<published>([^<]+)<\/published>/.exec(body)?.[1]?.trim() ?? null
    const viewsRaw = /<media:statistics\s+views="(\d+)"/.exec(body)?.[1]
    const views = viewsRaw ? Number(viewsRaw) : null
    entries.push({
      videoId,
      title: decode(rawTitle).trim().slice(0, 300) || videoId,
      channelId: fallback.channelId,
      channelTitle,
      channelAvatarUrl: fallback.avatarUrl || null,
      thumbnailUrl: videoThumbnail(videoId),
      durationText: null,
      durationSeconds: null,
      viewCountText: formatViewCount(views),
      publishedText: null,
      publishedAt,
    })
  }
  return entries
}

export async function fetchChannelRss(
  fallback: Pick<YoutubeChannelSummary, 'channelId' | 'title' | 'avatarUrl'>,
  fetchImpl: typeof fetch = fetch,
): Promise<YoutubeVideoSummary[]> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), RSS_TIMEOUT_MS)
  try {
    const response = await fetchImpl(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(fallback.channelId)}`,
      {
        headers: {
          'user-agent': WEB_UA,
          accept: 'application/atom+xml,application/xml,text/xml',
        },
        signal: controller.signal,
      },
    )
    if (!response.ok) throw new Error('unreachable')
    return parseRssFeed(await response.text(), fallback)
  } catch {
    throw new Error('unreachable')
  } finally {
    clearTimeout(timer)
  }
}

/** Metadata directly from a player response, used to save library rows. */
export function metaToSummary(meta: VideoMetadata): YoutubeVideoSummary {
  return {
    videoId: meta.videoId,
    title: meta.title,
    channelId: meta.channelId,
    channelTitle: meta.channelTitle,
    channelAvatarUrl: null,
    thumbnailUrl: meta.thumbnailUrl,
    durationText: formatDuration(meta.durationSeconds),
    durationSeconds: meta.durationSeconds,
    viewCountText: formatViewCount(meta.viewCount),
    publishedText: null,
    publishedAt: meta.publishedAt,
  }
}

/** Convenience for callers that need the curated row without importing it. */
export function starterChannel(channelId: string): StarterChannel | undefined {
  return STARTER_CHANNELS.find((channel) => channel.channelId === channelId)
}
