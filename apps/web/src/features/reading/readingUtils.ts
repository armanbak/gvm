/**
 * Pure helpers for the reading room. Kept out of React so the paragraph
 * segmentation (the fiddliest part) can be unit tested under node.
 */
import type { BookHighlight, HighlightColor } from '@wortschatz/shared'

export interface ReaderPrefs {
  fontSize: number
  lineHeight: number
  fontFamily: 'serif' | 'sans'
  justify: boolean
}

export const READER_PREFS_KEY = 'wortschatz.reader.v1'

export const DEFAULT_READER_PREFS: ReaderPrefs = {
  fontSize: 19,
  lineHeight: 1.75,
  fontFamily: 'serif',
  justify: false,
}

const MIN_FONT_SIZE = 15
const MAX_FONT_SIZE = 30
const MIN_LINE_HEIGHT = 1.4
const MAX_LINE_HEIGHT = 2.2

/** Defensive read: a broken or half-written value falls back per field. */
export function parseReaderPrefs(raw: unknown): ReaderPrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_READER_PREFS }
  const record = raw as Partial<ReaderPrefs>
  const clamp = (value: unknown, min: number, max: number, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.min(max, Math.max(min, value))
      : fallback
  return {
    fontSize: clamp(record.fontSize, MIN_FONT_SIZE, MAX_FONT_SIZE, DEFAULT_READER_PREFS.fontSize),
    lineHeight: clamp(
      record.lineHeight,
      MIN_LINE_HEIGHT,
      MAX_LINE_HEIGHT,
      DEFAULT_READER_PREFS.lineHeight,
    ),
    fontFamily: record.fontFamily === 'sans' ? 'sans' : 'serif',
    justify: record.justify === true,
  }
}

export function loadReaderPrefs(): ReaderPrefs {
  try {
    const raw = localStorage.getItem(READER_PREFS_KEY)
    return raw ? parseReaderPrefs(JSON.parse(raw)) : { ...DEFAULT_READER_PREFS }
  } catch {
    return { ...DEFAULT_READER_PREFS }
  }
}

export function saveReaderPrefs(prefs: ReaderPrefs): void {
  try {
    localStorage.setItem(READER_PREFS_KEY, JSON.stringify(prefs))
  } catch {
    /* Private mode: preferences last for this page only. */
  }
}

/** 0-100, and 100 only when the last chapter's end was actually reached. */
export function progressPercent(book: {
  chapterCount: number
  progress: { chapterIndex: number; scrollRatio: number } | null
}): number {
  if (!book.progress || book.chapterCount <= 0) return 0
  const chapterShare = 1 / book.chapterCount
  const value = (book.progress.chapterIndex + book.progress.scrollRatio) * chapterShare
  return Math.max(0, Math.min(100, Math.round(value * 100)))
}

export interface ParagraphSegment {
  text: string
  highlight: BookHighlight | null
}

/**
 * Cuts a paragraph into plain and highlighted runs. Overlapping highlights are
 * tolerated: earlier ranges win and a later overlap is clipped, so the text is
 * never duplicated or lost.
 */
export function segmentParagraph(
  text: string,
  highlights: readonly BookHighlight[],
): ParagraphSegment[] {
  const ranges = highlights
    .map((highlight) => ({
      highlight,
      start: Math.max(0, Math.min(text.length, highlight.start)),
      end: Math.max(0, Math.min(text.length, highlight.end)),
    }))
    .filter((range) => range.end > range.start)
    .sort((a, b) => a.start - b.start || a.end - b.end)

  const segments: ParagraphSegment[] = []
  let cursor = 0
  for (const range of ranges) {
    if (range.start > cursor) {
      segments.push({ text: text.slice(cursor, range.start), highlight: null })
      cursor = range.start
    }
    if (range.end <= cursor) continue
    segments.push({ text: text.slice(cursor, range.end), highlight: range.highlight })
    cursor = range.end
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), highlight: null })
  return segments.length > 0 ? segments : [{ text, highlight: null }]
}

/** CSS background per highlight colour, readable in both themes. */
export const HIGHLIGHT_BACKGROUNDS: Record<HighlightColor, string> = {
  yellow: 'rgba(224, 169, 59, 0.36)',
  green: 'rgba(79, 174, 134, 0.32)',
  blue: 'rgba(76, 123, 217, 0.3)',
  pink: 'rgba(212, 96, 122, 0.3)',
  purple: 'rgba(142, 107, 174, 0.3)',
  teal: 'rgba(63, 158, 158, 0.3)',
}

export function formatCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 10_000) return `${Math.round(value / 1000)}k`
  return value.toLocaleString('de-DE')
}
