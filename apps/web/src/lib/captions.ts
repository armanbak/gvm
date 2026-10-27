import type { CaptionCue } from '@wortschatz/shared'

/** A YouTube link distilled to what the captions API needs. */
export type VideoLink =
  | { kind: 'video'; videoId: string }
  | { kind: 'playlist'; playlistId: string }
  | { kind: 'none' }

const VIDEO_ID_PATTERNS = [
  /(?:youtube\.com\/watch\?(?:.*[?&])?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/,
]
const PLAYLIST_PATTERN = /[?&]list=([A-Za-z0-9_-]{10,64})/
const BARE_PLAYLIST_PATTERN = /^(?:PL|UU|OL|RD|FL|LL)[A-Za-z0-9_-]{10,60}$/

/**
 * Playlist-first parsing for the "save a playlist" flow. A watch URL with a
 * `list` parameter is treated as its playlist, which is what the user pasted.
 */
export function parsePlaylistLink(input: string): string | null {
  const text = input.trim()
  if (!text) return null
  const list = PLAYLIST_PATTERN.exec(text)
  if (list?.[1]) return list[1]
  if (BARE_PLAYLIST_PATTERN.test(text)) return text
  return null
}

/** Parses a pasted YouTube URL into a video id, a playlist id, or neither. */
export function parseVideoLink(input: string): VideoLink {
  const text = input.trim()
  if (!text) return { kind: 'none' }
  for (const pattern of VIDEO_ID_PATTERNS) {
    const match = pattern.exec(text)
    if (match?.[1]) return { kind: 'video', videoId: match[1] }
  }
  // Bare eleven-char ids paste straight from shares and thumbnails.
  if (/^[A-Za-z0-9_-]{11}$/.test(text)) return { kind: 'video', videoId: text }
  const list = PLAYLIST_PATTERN.exec(text)
  if (list?.[1]) return { kind: 'playlist', playlistId: list[1] }
  return { kind: 'none' }
}

function parseTimestamp(stamp: string): number | null {
  const parts = stamp.replace(',', '.').trim().split(':').map(Number)
  if (parts.some((part) => !Number.isFinite(part))) return null
  let seconds = 0
  for (const part of parts) seconds = seconds * 60 + (part ?? 0)
  return Math.round(seconds * 100) / 100
}

function cleanText(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Parses an uploaded subtitle file (WebVTT or SubRip). Returns cues in time
 * order; throws a readable message when nothing parses.
 */
export function parseSubtitleFile(text: string): CaptionCue[] {
  const normalized = text.replace(/\r/g, '').trim()
  if (!normalized) throw new Error('That subtitle file is empty.')
  const blocks = normalized.split(/\n\n+/)
  const cues: CaptionCue[] = []
  for (const block of blocks) {
    const lines = block.split('\n').filter((line) => line.trim().length > 0)
    const timingIndex = lines.findIndex((line) => line.includes('-->'))
    if (timingIndex === -1) continue
    const timing = (lines[timingIndex] ?? '').split('-->').map((s) => s.trim())
    const from = timing[0]
    // WebVTT cue settings ("align:start position:0%", "line:90%") follow the
    // end timestamp; parsing them as part of the time drops every such cue.
    const to = timing[1]?.split(/\s+/)[0]
    const start = from ? parseTimestamp(from) : null
    const end = to ? parseTimestamp(to) : null
    const content = cleanText(lines.slice(timingIndex + 1).join(' '))
    if (start === null || end === null || end <= start || !content) continue
    cues.push({ start, end, text: content })
  }
  if (cues.length === 0) throw new Error('No subtitles found — is that a .vtt or .srt file?')
  return cues.sort((a, b) => a.start - b.start)
}

/** The cue covering `time`, or null in a gap. Later cues win overlaps. */
export function cueAtTime(cues: CaptionCue[], time: number): number {
  let found = -1
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i]!
    if (time >= cue.start && time < cue.end) found = i
  }
  return found
}

/** The last `count` cues up to and including the one covering `time`. */
export function cueWindow(cues: CaptionCue[], time: number, count: number): number[] {
  const active = cueAtTime(cues, time)
  const end = active === -1 ? cues.findIndex((cue) => cue.start > time) : active + 1
  const last = (end === -1 ? cues.length : end) - 1
  // Before playback reaches the first cue, preview the opening lines.
  if (last < 0) return cues.slice(0, Math.max(0, count)).map((_, i) => i)
  const first = Math.max(0, last - count + 1)
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
}

/**
 * A cue plus its neighbours as one lookup context (capped like
 * selections). Two cues each side: spoken sentences routinely spill across
 * three or more short subtitle lines, and the AI needs the whole sentence
 * to resolve sense and separable-verb splits.
 */
export function cueContext(cues: CaptionCue[], index: number): string {
  const parts: string[] = []
  for (const i of [index - 2, index - 1, index, index + 1, index + 2]) {
    const cue = cues[i]
    if (cue) parts.push(cue.text)
  }
  return parts.join(' ').slice(0, 600)
}
