/**
 * Project Gutenberg text fetching and chapter splitting. Gutenberg serves a
 * plain text file with a boilerplate header/footer; the reader only needs the
 * book itself, split into chapters that are small enough to cache and fetch
 * comfortably from D1.
 */
import {
  MAX_BOOK_CHAPTERS,
  MAX_CHAPTER_CHARS,
  countWords,
} from '@wortschatz/shared'

const FETCH_TIMEOUT_MS = 25_000
const USER_AGENT = 'Wortschatz/0.1 (German learning reader)'

export interface ParsedGutenbergBook {
  title: string
  author: string
  text: string
}

export interface BookChapterPart {
  title: string
  text: string
}

/** Gutenberg has a few URL shapes depending on when the ebook was uploaded. */
function candidateUrls(id: number): string[] {
  return [
    `https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`,
    `https://www.gutenberg.org/files/${id}/${id}-0.txt`,
    `https://www.gutenberg.org/files/${id}/${id}.txt`,
  ]
}

function charsetOf(contentType: string | null, bytes: Uint8Array): string {
  const header = /charset=([^;\s]+)/i.exec(contentType ?? '')?.[1]
  if (header) return header.replace(/["']/g, '')
  // Inspect the first bytes for an XML/HTML charset declaration.
  const head = new TextDecoder('latin1').decode(bytes.slice(0, 2048))
  const meta = /charset=["']?([A-Za-z0-9_-]+)/i.exec(head)?.[1]
  return meta ?? 'utf-8'
}

function decode(bytes: Uint8Array, charset: string): string {
  try {
    return new TextDecoder(charset, { fatal: false, ignoreBOM: true }).decode(bytes)
  } catch {
    return new TextDecoder('utf-8', { fatal: false, ignoreBOM: true }).decode(bytes)
  }
}

/** Removes the Gutenberg header/footer and reads the title/author from it. */
export function cleanGutenbergText(raw: string): ParsedGutenbergBook {
  let text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const header = text.slice(0, 6000)
  const title =
    /^Title:\s*(.+)$/im.exec(header)?.[1]?.trim() ||
    /^Titel:\s*(.+)$/im.exec(header)?.[1]?.trim() ||
    ''
  const author =
    /^Author:\s*(.+)$/im.exec(header)?.[1]?.trim() ||
    /^Autor(?:in)?:\s*(.+)$/im.exec(header)?.[1]?.trim() ||
    ''

  const start = /^\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*\s*$/im.exec(text)
  if (start) {
    const after = text.indexOf('\n', start.index + start[0].length)
    text = after >= 0 ? text.slice(after + 1) : ''
  } else {
    // Some files use a shorter header. Cut at the first chapter-ish marker only
    // when the boilerplate is clearly present.
    const marker = text.search(/\n(?:Kapitel|Chapter)\s+[IVXLCDM0-9]+\b/i)
    if (marker > 0 && /project gutenberg/i.test(text.slice(0, marker))) {
      text = text.slice(marker + 1)
    }
  }

  const end = /^\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*\s*$/im.exec(text)
  if (end) text = text.slice(0, end.index)
  // The footer also appears without the stars in older files.
  const footer = /\nEnd of (?:the )?Project Gutenberg(?:'s)?[^\n]*/i.exec(text)
  if (footer) text = text.slice(0, footer.index)

  return {
    title: title || 'Unbekannter Titel',
    author,
    text: text.replace(/\n{4,}/g, '\n\n\n').trim(),
  }
}

/** Downloads one Gutenberg text and returns its cleaned body. */
export async function fetchGutenbergText(
  id: number,
  fetchImpl: typeof fetch = fetch,
): Promise<ParsedGutenbergBook> {
  let lastError: unknown = null
  for (const url of candidateUrls(id)) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
    try {
      const response = await fetchImpl(url, {
        headers: { 'user-agent': USER_AGENT, accept: 'text/plain,*/*' },
        redirect: 'follow',
        signal: controller.signal,
      })
      if (!response.ok) {
        lastError = new Error(`Gutenberg replied ${response.status}`)
        continue
      }
      const bytes = new Uint8Array(await response.arrayBuffer())
      const parsed = cleanGutenbergText(decode(bytes, charsetOf(response.headers.get('content-type'), bytes)))
      if (!parsed.text.trim()) {
        lastError = new Error('Gutenberg returned an empty text.')
        continue
      }
      return parsed
    } catch (error) {
      lastError = error
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastError instanceof Error ? lastError : new Error('That book could not be downloaded.')
}

const ORDINAL_HEADING =
  /^\p{L}+(?:tes|ter|ten)\s+(?:kapitel|buch|teil|abschnitt)\b/iu

// A keyword heading is the keyword plus at most a number; prose lines that
// merely start with "Teil" or "Buch" must stay in the chapter body.
const KEYWORD_HEADING =
  /^(?:kapitel|chapter|buch|teil|abschnitt)\b(?:\s+(?:\d{1,3}|[IVXLCDM]{1,10}))?\s*[.:]?$/i

const SOLO_HEADING = /^(?:prolog|epilog|vorwort|nachwort|einleitung|inhalt)\s*[.:]?$/i

function isHeading(line: string): boolean {
  const text = line.trim()
  if (!text || text.length > 100) return false
  if (ORDINAL_HEADING.test(text)) return true
  if (KEYWORD_HEADING.test(text) || SOLO_HEADING.test(text)) return true
  if (/^[IVXLCDM]{1,10}\.?$/.test(text)) return true
  if (/^\d{1,3}\.\s*$/.test(text)) return true
  if (/^\d{1,3}\.?\s*[A-ZÄÖÜ][^.!?]{0,80}$/.test(text)) return true
  return false
}

/** Splits oversized chapter text at paragraph boundaries, never mid-sentence. */
function capChapter(title: string, text: string): BookChapterPart[] {
  if (text.length <= MAX_CHAPTER_CHARS) return [{ title, text }]
  const paragraphs = text.split(/\n\s*\n+/)
  const out: BookChapterPart[] = []
  let current = ''
  for (const paragraph of paragraphs) {
    if (current && current.length + paragraph.length + 2 > MAX_CHAPTER_CHARS) {
      out.push({ title: out.length === 0 ? title : `${title} (${out.length + 1})`, text: current.trim() })
      current = ''
    }
    current += (current ? '\n\n' : '') + paragraph
  }
  if (current.trim()) out.push({ title: out.length === 0 ? title : `${title} (${out.length + 1})`, text: current.trim() })
  return out
}

function chunkByLength(text: string): BookChapterPart[] {
  if (text.length <= 30_000) return [{ title: 'Text', text }]
  const target = 18_000
  const paragraphs = text.split(/\n\s*\n+/)
  const out: BookChapterPart[] = []
  let current = ''
  for (const paragraph of paragraphs) {
    if (current && current.length + paragraph.length + 2 > target) {
      out.push({ title: `Teil ${out.length + 1}`, text: current.trim() })
      current = ''
    }
    current += (current ? '\n\n' : '') + paragraph
  }
  if (current.trim()) out.push({ title: `Teil ${out.length + 1}`, text: current.trim() })
  return out
}

/**
 * Splits a book into readable chapters. Real headings win; a book without
 * usable headings is divided into equal parts at paragraph boundaries.
 */
export function splitBookIntoChapters(rawText: string): BookChapterPart[] {
  const text = rawText.replace(/\r\n?/g, '\n').trim()
  if (!text) return []

  const lines = text.split('\n')
  const headings: { index: number; title: string }[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    if (isHeading(line)) headings.push({ index, title: line.trim().replace(/[.:]\s*$/, '') })
  }

  let chapters: BookChapterPart[] = []
  if (headings.length >= 2) {
    const preamble = lines.slice(0, headings[0]!.index).join('\n').trim()
    if (preamble.length > 300) {
      chapters.push({ title: 'Einleitung', text: preamble })
    }
    headings.forEach((heading, position) => {
      const next = headings[position + 1]?.index ?? lines.length
      const body = lines.slice(heading.index + 1, next).join('\n').trim()
      if (body) chapters.push({ title: heading.title, text: body })
    })
  }
  if (chapters.length < 2) chapters = chunkByLength(text)

  // A heading with barely any text is noise, not a chapter.
  const merged: BookChapterPart[] = []
  for (const chapter of chapters) {
    const previous = merged[merged.length - 1]
    if (previous && chapter.text.length < 120) {
      previous.text = `${previous.text}\n\n${chapter.text}`.trim()
      continue
    }
    merged.push(chapter)
  }

  const capped = merged.flatMap((chapter) => capChapter(chapter.title, chapter.text))
  return capped
    .filter((chapter) => chapter.text.trim().length > 0)
    .slice(0, MAX_BOOK_CHAPTERS)
    .map((chapter, index) => ({
      title: chapter.title || `Teil ${index + 1}`,
      text: chapter.text,
    }))
}

/** Word count for the shelf; kept here so imports and Gutenberg agree. */
export function bookWordCount(chapters: readonly BookChapterPart[]): number {
  return chapters.reduce((total, chapter) => total + countWords(chapter.text), 0)
}
