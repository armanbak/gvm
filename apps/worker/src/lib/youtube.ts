/**
 * YouTube subtitles via the Innertube Android client. Plain watch-page
 * scraping is behind YouTube's proof-of-origin wall (HTTP 200 with an empty
 * body) and the WEB/TV player endpoints refuse server IPs — the ANDROID
 * client returns playability OK plus caption tracks.
 *
 * Flow: player(videoId) → captionTracks → pick German (manual, else ASR) →
 * timedtext XML/VTT → cues. Playlists resolve through the browse endpoint.
 */
import type {
  CaptionCue,
  CaptionTrack,
  PlaylistVideo,
  VideoMetadata,
} from '@wortschatz/shared'

/** Google's public embed key, shipped in every YouTube embed. */
const INNERTUBE_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8'
const INNERTUBE_CLIENT = { clientName: 'ANDROID', clientVersion: '20.10.38' }
/** One attempt only: caption fetches must fail fast, never stall the worker. */
const TIMEOUT_MS = 15_000
const ANDROID_UA = 'com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip'
/** Auto-generated tracks are noise for exact study: prefer manual ones. */
const ASR_PENALTY = 10
/** Visitor tokens stay valid far longer; hourly refresh is plenty. */
const VISITOR_TTL_MS = 60 * 60 * 1000

/** Last seen visitorData, shared by every call in this isolate. */
let cachedVisitorData: { token: string; fetchedAt: number } | null = null

/** Test-only reset for the module-level token cache. */
export function resetVisitorDataCache(): void {
  cachedVisitorData = null
}

function readVisitorData(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) return null
  const token = (payload as { responseContext?: { visitorData?: unknown } }).responseContext
    ?.visitorData
  return typeof token === 'string' && token.length > 0 ? token : null
}

function harvestVisitorData(payload: unknown): void {
  const token = readVisitorData(payload)
  if (token) cachedVisitorData = { token, fetchedAt: Date.now() }
}

function freshVisitorData(): string | null {
  if (!cachedVisitorData) return null
  if (Date.now() - cachedVisitorData.fetchedAt > VISITOR_TTL_MS) {
    cachedVisitorData = null
    return null
  }
  return cachedVisitorData.token
}

/**
 * Fallback token source when a refusal carries none: the embed page embeds
 * a visitorData token in a fraction of a watch page's weight.
 */
async function fetchEmbedVisitorData(videoId: string, fetchImpl: typeof fetch): Promise<string | null> {
  const { status, body } = await getText(
    `https://www.youtube.com/embed/${videoId}`,
    fetchImpl,
  ).catch(() => ({ status: 0, body: '' }))
  if (status !== 200) return null
  const match = /"visitorData":"([^"]+)"/.exec(body)
  return match?.[1] ?? null
}

export interface TrackInfo {
  lang: string
  kind: 'manual' | 'asr'
  baseUrl: string
}

interface PlayerResponse {
  playabilityStatus?: { status?: string; reason?: string }
  videoDetails?: {
    title?: string
    author?: string
    channelId?: string
    lengthSeconds?: string
    viewCount?: string
    shortDescription?: string
    thumbnail?: { thumbnails?: { url?: string; width?: number; height?: number }[] }
  }
  microformat?: {
    playerMicroformatRenderer?: {
      publishDate?: string
      uploadDate?: string
      ownerChannelName?: string
    }
  }
  captions?: {
    playerCaptionsTracklistRenderer?: {
      captionTracks?: {
        languageCode?: string
        kind?: string
        baseUrl?: string
      }[]
    }
  }
}

async function postInnertube(
  endpoint: string,
  payload: Record<string, unknown>,
  fetchImpl: typeof fetch,
  visitorData?: string,
  host = 'https://www.youtube.com',
): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetchImpl(
      `${host}/youtubei/v1/${endpoint}?key=${INNERTUBE_KEY}`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': ANDROID_UA,
          origin: 'https://www.youtube.com',
          referer: 'https://www.youtube.com/',
          'x-goog-api-format-version': '1',
          'x-youtube-client-name': '3',
          'x-youtube-client-version': INNERTUBE_CLIENT.clientVersion,
        },
        body: JSON.stringify({
          context: {
            client: { ...INNERTUBE_CLIENT, hl: 'de', gl: 'DE', ...(visitorData ? { visitorData } : {}) },
          },
          racyCheckOk: true,
          contentCheckOk: true,
          ...payload,
        }),
        signal: controller.signal,
      },
    )
    if (!response.ok) throw new Error(`upstream ${response.status}`)
    return (await response.json()) as unknown
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Lightweight existence check: oEmbed answers without any auth or bot wall.
 * 200 means the video is public; 4xx means deleted or private. A network
 * failure throws — without metadata, "private" would be a guess.
 */
async function videoExists(videoId: string, fetchImpl: typeof fetch): Promise<boolean> {
  const { status } = await getText(
    `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
    fetchImpl,
  ).catch(() => {
    throw new Error('oembed-unreachable')
  })
  return status === 200
}

async function getText(
  url: string,
  fetchImpl: typeof fetch,
): Promise<{ status: number; body: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetchImpl(url, { headers: { 'user-agent': ANDROID_UA } })
    const body = await response.text().catch(() => '')
    return { status: response.status, body }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Turns a refused player response into a coded error the route maps to a
 * user-facing message: bot wall vs private vs age gate vs truly unplayable.
 * A sign-in demand on a video oEmbed can see is YouTube's bot check, not a
 * private video — conflating the two sends readers down the wrong path.
 */
async function classifyUnplayable(
  videoId: string,
  player: PlayerResponse,
  fetchImpl: typeof fetch,
): Promise<Error> {
  const status = player.playabilityStatus?.status ?? 'UNKNOWN'
  const reason = (player.playabilityStatus?.reason ?? '').trim()
  if (/private/i.test(status) || /private/i.test(reason)) return new Error('private')
  if (/age|racy/i.test(status) || /age/i.test(reason)) return new Error('age-gate')
  if (status === 'LOGIN_REQUIRED') {
    try {
      return new Error((await videoExists(videoId, fetchImpl)) ? 'bot-check' : 'private')
    } catch {
      return new Error('unreachable')
    }
  }
  if (status === 'UNPLAYABLE' && /embed|other websites/i.test(reason)) return new Error('embed-disabled')
  const suffix = reason ? `:${reason.slice(0, 160)}` : ''
  return new Error(`unplayable${suffix}`)
}

/** Canonical thumbnail host used everywhere (already allowed by the CSP). */
export function videoThumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
}

function positiveInt(raw: string | undefined): number | null {
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? Math.round(value) : null
}

function parsePlayerMeta(videoId: string, player: PlayerResponse): VideoMetadata {
  const details = player.videoDetails ?? {}
  const micro = player.microformat?.playerMicroformatRenderer
  return {
    videoId,
    title: details.title ?? videoId,
    channelId: details.channelId ?? null,
    channelTitle: details.author ?? micro?.ownerChannelName ?? '',
    thumbnailUrl: videoThumbnail(videoId),
    durationSeconds: positiveInt(details.lengthSeconds),
    viewCount: positiveInt(details.viewCount),
    description: (details.shortDescription ?? '').slice(0, 5000),
    publishedAt: micro?.publishDate ?? micro?.uploadDate ?? null,
  }
}

/** Caption tracks of one video, in API order. Throws a coded error otherwise. */
export async function fetchTrackList(
  videoId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ title: string; tracks: TrackInfo[]; meta: VideoMetadata }> {
  let player: PlayerResponse
  const attempt = async (token?: string, host?: string): Promise<PlayerResponse> => {
    try {
      return (await postInnertube('player', { videoId }, fetchImpl, token, host)) as PlayerResponse
    } catch {
      throw new Error('unreachable')
    }
  }
  player = await attempt(freshVisitorData() ?? undefined)
  harvestVisitorData(player)
  // The sign-in wall usually falls to a fresh visitor token: the refusal
  // itself carries one. Retry twice — the second after a short breather,
  // since the wall is often rate-triggered and transient.
  for (let round = 0; player.playabilityStatus?.status === 'LOGIN_REQUIRED' && round < 2; round += 1) {
    const token = readVisitorData(player) ?? (await fetchEmbedVisitorData(videoId, fetchImpl))
    if (!token) break
    cachedVisitorData = { token, fetchedAt: Date.now() }
    if (round === 1) await new Promise((resolve) => setTimeout(resolve, 3000))
    player = await attempt(token)
    harvestVisitorData(player)
  }
  // Last resort: the music frontend scores the same request differently.
  if (player.playabilityStatus?.status === 'LOGIN_REQUIRED') {
    try {
      const alt = (await postInnertube(
        'player',
        { videoId },
        fetchImpl,
        freshVisitorData() ?? undefined,
        'https://music.youtube.com',
      )) as PlayerResponse
      harvestVisitorData(alt)
      player = alt
    } catch {
      /* keep the original refusal for classification */
    }
  }
  const status = player.playabilityStatus?.status
  if (status !== 'OK') {
    throw await classifyUnplayable(videoId, player, fetchImpl)
  }
  const raw = player.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []
  const tracks: TrackInfo[] = []
  for (const track of raw) {
    if (!track.languageCode || !track.baseUrl) continue
    tracks.push({
      lang: track.languageCode,
      kind: track.kind === 'asr' ? 'asr' : 'manual',
      baseUrl: track.baseUrl,
    })
  }
  const meta = parsePlayerMeta(videoId, player)
  return { title: meta.title, tracks, meta }
}

/**
 * German first: exact `de`, then any German variant, manual before ASR.
 * Returns null with the available languages when nothing German exists.
 */
export function pickGermanTrack(tracks: TrackInfo[]): { track: TrackInfo | null; available: string[] } {
  const available = [...new Set(tracks.map((t) => t.lang))]
  const score = (t: TrackInfo): number => {
    let points = t.kind === 'asr' ? ASR_PENALTY : 0
    if (t.lang === 'de') points += 0
    else if (t.lang.startsWith('de')) points += 1
    else points += 100
    return points
  }
  const ranked = [...tracks].sort((a, b) => score(a) - score(b))
  const best = ranked[0]
  if (!best || score(best) >= 100) return { track: null, available }
  return { track: best, available }
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
}

function cleanCueText(raw: string): string {
  return decodeEntities(raw.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
}

function parseSrvXml(body: string): CaptionCue[] {
  const cues: CaptionCue[] = []
  const paragraph = /<p\s+([^>]*)>([\s\S]*?)<\/p>/g
  let match: RegExpExecArray | null
  while ((match = paragraph.exec(body)) !== null) {
    // oxlint-disable-next-line no-unused-vars
    const [, attrs = '', inner = ''] = match as unknown as [string, string, string]
    const start = /t="(\d+)"/.exec(attrs)?.[1]
    const dur = /d="(\d+)"/.exec(attrs)?.[1]
    const text = cleanCueText(inner)
    if (start === undefined || !text) continue
    const from = Math.round((Number(start) / 1000) * 100) / 100
    cues.push({
      start: from,
      end: Math.round((from + (dur === undefined ? 2 : Number(dur) / 1000)) * 100) / 100,
      text,
    })
  }
  return cues
}

function parseTimestamp(stamp: string): number {
  const parts = stamp.replace(',', '.').split(':').map(Number)
  let seconds = 0
  for (const part of parts) seconds = seconds * 60 + (part ?? 0)
  return Math.round(seconds * 100) / 100
}

function parseVtt(body: string): CaptionCue[] {
  const cues: CaptionCue[] = []
  const blocks = body.replace(/\r/g, '').split(/\n\n+/)
  for (const block of blocks) {
    const lines = block.split('\n').filter((line) => line.trim().length > 0)
    const timingIndex = lines.findIndex((line) => line.includes('-->'))
    if (timingIndex === -1) continue
    const timing = lines[timingIndex] ?? ''
    const [from, to] = timing.split('-->').map((s) => s.trim())
    if (!from || !to) continue
    const text = cleanCueText(lines.slice(timingIndex + 1).join(' '))
    if (!text) continue
    cues.push({ start: parseTimestamp(from), end: parseTimestamp(to), text })
  }
  return cues
}

/** Parses whatever timedtext answers: srv XML or WebVTT. */
export function parseTimedtext(body: string): CaptionCue[] {
  const trimmed = body.trim()
  if (!trimmed) return []
  if (trimmed.startsWith('WEBVTT')) return parseVtt(trimmed)
  if (trimmed.includes('<timedtext') || trimmed.includes('<p ')) return parseSrvXml(trimmed)
  return []
}

/** One track of one video, parsed into cues. Throws 'empty' on blank answers. */
export async function fetchTrackCues(
  track: TrackInfo,
  fetchImpl: typeof fetch = fetch,
): Promise<CaptionCue[]> {
  for (const format of ['&fmt=vtt', '']) {
    const { status, body } = await getText(`${track.baseUrl}${format}`, fetchImpl).catch(() => ({
      status: 0,
      body: '',
    }))
    if (status !== 200) continue
    const cues = parseTimedtext(body)
    if (cues.length > 0) return cues
  }
  throw new Error('empty')
}

/** A video's German captions: title plus the single best track, parsed. */
export async function fetchVideoCaptions(
  videoId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ title: string; track: CaptionTrack; meta: VideoMetadata }> {
  const { title, tracks, meta } = await fetchTrackList(videoId, fetchImpl)
  const { track, available } = pickGermanTrack(tracks)
  if (!track) {
    const have = available.length > 0 ? available.join(', ') : 'none'
    throw new Error(`no-german:${have}`)
  }
  const cues = await fetchTrackCues(track, fetchImpl)
  return { title, track: { lang: track.lang, kind: track.kind, cues }, meta }
}

interface BrowseResponse {
  contents?: unknown
  continuationContents?: unknown
  onResponseReceivedActions?: unknown
  metadata?: unknown
  header?: unknown
  title?: unknown
}

/** Finds every playlistVideoRenderer anywhere in a browse response. */
function collectPlaylistVideos(node: unknown, out: PlaylistVideo[]): void {
  if (Array.isArray(node)) {
    for (const item of node) collectPlaylistVideos(item, out)
    return
  }
  if (typeof node !== 'object' || node === null) return
  const record = node as Record<string, unknown>
  const renderer = record['playlistVideoRenderer'] as
    | {
        videoId?: unknown
        title?: { runs?: { text?: unknown }[] }
        thumbnail?: { thumbnails?: { url?: unknown }[] }
        shortBylineText?: {
          runs?: {
            text?: unknown
            navigationEndpoint?: { browseEndpoint?: { browseId?: unknown } }
          }[]
        }
        lengthText?: { simpleText?: unknown }
      }
    | undefined
  if (renderer && typeof renderer.videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(renderer.videoId)) {
    const title = renderer.title?.runs?.[0]?.text
    const byline = renderer.shortBylineText?.runs?.[0]
    const channelId = byline?.navigationEndpoint?.browseEndpoint?.browseId
    const duration = renderer.lengthText?.simpleText
    out.push({
      videoId: renderer.videoId,
      title: typeof title === 'string' && title.length > 0 ? title.slice(0, 300) : renderer.videoId,
      thumbnailUrl: videoThumbnail(renderer.videoId),
      channelId: typeof channelId === 'string' ? channelId : null,
      channelTitle: typeof byline?.text === 'string' ? byline.text : '',
      durationText: typeof duration === 'string' ? duration : null,
    })
    return
  }
  for (const value of Object.values(record)) collectPlaylistVideos(value, out)
}

/** Finds the first nextContinuationData token anywhere in a response. */
function collectContinuation(node: unknown): string | null {
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = collectContinuation(item)
      if (found) return found
    }
    return null
  }
  if (typeof node !== 'object' || node === null) return null
  const record = node as Record<string, unknown>
  const next = record['nextContinuationData'] as { continuation?: unknown } | undefined
  if (next && typeof next.continuation === 'string' && next.continuation.length > 0) {
    return next.continuation
  }
  for (const value of Object.values(record)) {
    const found = collectContinuation(value)
    if (found) return found
  }
  return null
}

function readRunsText(node: unknown): string | null {
  if (typeof node !== 'object' || node === null) return null
  const runs = (node as { runs?: { text?: unknown }[] }).runs
  const first = runs?.[0]?.text
  return typeof first === 'string' && first.length > 0 ? first.slice(0, 300) : null
}

/** Best-effort playlist title from a browse response. */
function collectPlaylistTitle(data: BrowseResponse): string | null {
  const stack: unknown[] = [data]
  while (stack.length > 0) {
    const node = stack.pop()
    if (Array.isArray(node)) {
      stack.push(...node)
      continue
    }
    if (typeof node !== 'object' || node === null) continue
    const record = node as Record<string, unknown>
    const meta = record['playlistMetadataRenderer'] as
      | { title?: unknown }
      | undefined
    if (meta && typeof meta.title === 'string' && meta.title.length > 0) {
      return meta.title.slice(0, 300)
    }
    const header = record['playlistHeaderRenderer'] as { title?: unknown } | undefined
    if (header) {
      const text = readRunsText(header.title)
      if (text) return text
    }
    stack.push(...Object.values(record))
  }
  return null
}

/** Best-effort text for a known renderer key (simpleText or runs). */
function collectTextByKeys(data: unknown, keys: string[]): string | null {
  const stack: unknown[] = [data]
  while (stack.length > 0) {
    const node = stack.pop()
    if (Array.isArray(node)) {
      stack.push(...node)
      continue
    }
    if (typeof node !== 'object' || node === null) continue
    const record = node as Record<string, unknown>
    for (const key of keys) {
      const value = record[key]
      if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 80)
      if (typeof value === 'object' && value !== null) {
        const simple = (value as { simpleText?: unknown }).simpleText
        if (typeof simple === 'string' && simple.trim()) return simple.trim().slice(0, 80)
        const runs = (value as { runs?: { text?: unknown }[] }).runs
        const text = runs?.map((run) => run.text).filter((part): part is string => typeof part === 'string').join('')
        if (text?.trim()) return text.trim().slice(0, 80)
      }
    }
    stack.push(...Object.values(record))
  }
  return null
}

export interface PlaylistPage {
  videos: PlaylistVideo[]
  nextCursor: string | null
  title: string | null
  thumbnailUrl: string | null
  channelId: string | null
  channelTitle: string | null
  videoCountText: string | null
}

/**
 * One page of a playlist. Pass the previous page's `nextCursor` to continue.
 * Videos are deduped within the page; callers dedupe across pages.
 */
export async function fetchPlaylistPage(
  playlistId: string,
  cursor: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<PlaylistPage> {
  let data: BrowseResponse
  try {
    data = (await postInnertube(
      'browse',
      cursor ? { continuation: cursor } : { browseId: `VL${playlistId}` },
      fetchImpl,
    )) as BrowseResponse
  } catch {
    throw new Error('unreachable')
  }
  const videos: PlaylistVideo[] = []
  collectPlaylistVideos(data?.contents ?? data, videos)
  const seen = new Set<string>()
  const deduped = videos.filter((v) => (seen.has(v.videoId) ? false : (seen.add(v.videoId), true)))
  const first = pageFirstVideo(data)
  return {
    videos: deduped,
    nextCursor: collectContinuation(data),
    title: collectPlaylistTitle(data),
    thumbnailUrl: first?.thumbnailUrl ?? null,
    channelId: first?.channelId ?? null,
    channelTitle: first?.channelTitle ?? null,
    videoCountText: collectTextByKeys(data, ['numVideosText', 'videoCountText', 'videoCount']),
  }
}

/** Reads the first playlist row from any renderer shape the Android client uses. */
function pageFirstVideo(data: unknown): PlaylistVideo | null {
  const videos: PlaylistVideo[] = []
  collectPlaylistVideos(data, videos)
  return videos[0] ?? null
}

/** Every video of a playlist (first page, up to a few hundred entries). */
export async function fetchPlaylistVideos(
  playlistId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PlaylistVideo[]> {
  const page = await fetchPlaylistPage(playlistId, null, fetchImpl)
  return page.videos
}
