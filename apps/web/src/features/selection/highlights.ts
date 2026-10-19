import { useEffect } from 'react'

const STORAGE_KEY = 'wortschatz.highlights.v1'
const HIGHLIGHT_NAME = 'reader-highlight'
const MAX_HIGHLIGHTS = 500
const APPLY_DELAY_MS = 120

/** Dispatched on `document` whenever a highlight is added or removed. */
export const HIGHLIGHTS_CHANGED = 'wortschatz:highlights'

export interface StoredHighlight {
  id: string
  /** Stable identity of the card (or other selectable block) it belongs to. */
  key: string
  /** Character offsets inside the block's text content. */
  start: number
  end: number
  /** The selected words, normalised so a shifted block is not mis-highlighted. */
  text: string
  createdAt: number
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function isStoredHighlight(value: unknown): value is StoredHighlight {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<StoredHighlight>
  return (
    typeof record.id === 'string' &&
    typeof record.key === 'string' &&
    typeof record.start === 'number' &&
    typeof record.end === 'number' &&
    typeof record.text === 'string' &&
    typeof record.createdAt === 'number' &&
    Number.isFinite(record.start) &&
    Number.isFinite(record.end) &&
    record.start >= 0 &&
    record.end > record.start
  )
}

export function loadHighlights(): StoredHighlight[] {
  const store = storage()
  if (!store) return []
  try {
    const raw = store.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(isStoredHighlight) : []
  } catch {
    return []
  }
}

function saveHighlights(records: StoredHighlight[]): void {
  const store = storage()
  if (store) {
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(records.slice(-MAX_HIGHLIGHTS)))
    } catch {
      /* Private mode: highlights last for this page only. */
    }
  }
  if (typeof document !== 'undefined') document.dispatchEvent(new Event(HIGHLIGHTS_CHANGED))
}

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** Adds a highlight, or returns the existing one for the exact same range. */
export function addHighlight(input: {
  key: string
  start: number
  end: number
  text: string
}): StoredHighlight {
  const existing = loadHighlights()
  const duplicate = existing.find(
    (record) =>
      record.key === input.key && record.start === input.start && record.end === input.end,
  )
  if (duplicate) return duplicate

  const record: StoredHighlight = { ...input, id: newId(), createdAt: Date.now() }
  saveHighlights([...existing, record])
  return record
}

export function removeHighlights(ids: readonly string[]): void {
  if (!ids.length) return
  const removed = new Set(ids)
  saveHighlights(loadHighlights().filter((record) => !removed.has(record.id)))
}

/** Every stored highlight that overlaps the given range. */
export function highlightsIn(key: string, start: number, end: number): StoredHighlight[] {
  return loadHighlights().filter(
    (record) => record.key === key && record.start < end && record.end > start,
  )
}

/** FNV-1a: short, stable, and enough to keep unrelated blocks apart. */
function fingerprint(value: string): string {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

/**
 * Where a selection lives. Cards that can move between pages set
 * `data-highlight-key` (the word id, the flash-card side, the grammar topic).
 * Everything else falls back to the route plus a fingerprint of its text, so
 * a highlight survives a re-render even when no explicit id was provided.
 */
export function highlightKeyFor(block: HTMLElement): string {
  const explicit = block.dataset.highlightKey
  if (explicit) return explicit
  const route = typeof window === 'undefined' ? '' : window.location.pathname
  const text = (block.textContent ?? '').replace(/\s+/g, ' ').trim()
  return `auto:${route}:${fingerprint(text)}`
}

/** The selection's character offset from the start of its block. */
export function offsetWithin(block: HTMLElement, node: Node, offset: number): number {
  try {
    const probe = document.createRange()
    probe.selectNodeContents(block)
    probe.setEnd(node, offset)
    return probe.toString().length
  } catch {
    return 0
  }
}

function pointAt(block: HTMLElement, offset: number): { node: Text; offset: number } | null {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
  let seen = 0
  let last: Text | null = null
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text
    const next = seen + text.data.length
    if (offset <= next) {
      return { node: text, offset: Math.max(0, Math.min(offset - seen, text.data.length)) }
    }
    seen = next
    last = text
  }
  return last ? { node: last, offset: last.data.length } : null
}

function rangeFor(block: HTMLElement, record: StoredHighlight): Range | null {
  const length = block.textContent?.length ?? 0
  if (record.end > length) return null
  const start = pointAt(block, record.start)
  const end = pointAt(block, record.end)
  if (!start || !end) return null

  const range = document.createRange()
  range.setStart(start.node, start.offset)
  range.setEnd(end.node, end.offset)
  // The block may have changed since the highlight was made (another word in
  // the same card, a language toggle). Only paint when the words still match.
  const text = range.toString().replace(/\s+/g, ' ').trim()
  return text === record.text ? range : null
}

/**
 * Repaints every stored highlight using the CSS Custom Highlight API. It does
 * not touch the DOM, so React can re-render a card without losing its marks.
 */
export function applyHighlights(): void {
  if (typeof CSS === 'undefined' || !CSS.highlights || typeof Highlight === 'undefined') return

  const records = loadHighlights()
  if (!records.length) {
    CSS.highlights.delete(HIGHLIGHT_NAME)
    return
  }

  const byKey = new Map<string, StoredHighlight[]>()
  for (const record of records) {
    const matches = byKey.get(record.key)
    if (matches) matches.push(record)
    else byKey.set(record.key, [record])
  }

  const ranges: Range[] = []
  for (const block of document.querySelectorAll<HTMLElement>('[data-selectable]')) {
    const matches = byKey.get(highlightKeyFor(block))
    if (!matches) continue
    for (const record of matches) {
      const range = rangeFor(block, record)
      if (range) ranges.push(range)
    }
  }

  if (ranges.length) CSS.highlights.set(HIGHLIGHT_NAME, new Highlight(...ranges))
  else CSS.highlights.delete(HIGHLIGHT_NAME)
}

export function clearHighlights(): void {
  if (typeof CSS !== 'undefined' && CSS.highlights) CSS.highlights.delete(HIGHLIGHT_NAME)
}

/**
 * Keeps highlights painted while the app renders, navigates, or fetches.
 * Mounted once by the always-present selection toolbar.
 */
export function useHighlightPainter(): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      clearTimeout(timer)
      timer = setTimeout(applyHighlights, APPLY_DELAY_MS)
    }

    applyHighlights()
    const observer = new MutationObserver(schedule)
    observer.observe(document.body, { childList: true, subtree: true, characterData: true })
    document.addEventListener(HIGHLIGHTS_CHANGED, schedule)

    return () => {
      clearTimeout(timer)
      observer.disconnect()
      document.removeEventListener(HIGHLIGHTS_CHANGED, schedule)
      clearHighlights()
    }
  }, [])
}
