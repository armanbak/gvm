import { useEffect, useState } from 'react'
import { highlightKeyFor, offsetWithin } from './highlights'

/** Longest selection worth asking about: counted without the spaces. */
const MAX_CHARS = 200
const DEBOUNCE_MS = 150

export interface TextSelection {
  /** The selected text, whitespace folded and within `MAX_CHARS`. */
  text: string
  /** The sentence the selection came from, so the answer has a context. */
  context: string
  /** Where it sits on screen, for a toolbar that follows it around. */
  rect: { left: number; top: number; bottom: number; width: number }
  /** Stable identity of the card or block the selection belongs to. */
  key: string
  /** The selection's character offsets inside that block, for highlighting. */
  start: number
  end: number
}

function elementOf(node: Node): HTMLElement | null {
  return node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : (node.parentElement ?? null)
}

function normalize(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

/** The sentence around the selection, folded onto one line and never too long. */
function sentenceAround(blockText: string, selection: string): string {
  const flat = normalize(blockText)
  const at = flat.indexOf(selection)
  if (at < 0) return flat.slice(0, 600)
  const before = flat.slice(0, at)
  const after = flat.slice(at + selection.length)
  const open = Math.max(
    before.lastIndexOf('.'),
    before.lastIndexOf('!'),
    before.lastIndexOf('?'),
    before.lastIndexOf('،'),
    before.lastIndexOf('؛'),
  )
  const start = open < 0 ? 0 : open + 1
  const close = after.search(/[.!?؟](\s|$)/)
  const end = close < 0 ? flat.length : at + selection.length + close + 1
  return flat.slice(start, end).slice(0, 600)
}

function read(): TextSelection | null {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null

  const range = selection.getRangeAt(0)
  const text = normalize(selection.toString())
  if (!text || text.replace(/\s/g, '').length > MAX_CHARS) return null

  const startBox = elementOf(range.startContainer)?.closest<HTMLElement>('[data-selectable]')
  const endBox = elementOf(range.endContainer)?.closest<HTMLElement>('[data-selectable]')
  if (!startBox || startBox !== endBox) return null

  // jsdom has no boxes to measure; a browser with an empty one is not worth
  // following around anyway.
  const measured =
    typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : null
  if (measured && measured.width === 0 && measured.height === 0) return null
  const box = measured ?? { left: 0, top: 0, bottom: 0, width: 0 }

  const start = offsetWithin(startBox, range.startContainer, range.startOffset)
  const end = offsetWithin(startBox, range.endContainer, range.endOffset)
  if (end <= start) return null

  return {
    text,
    context: sentenceAround(startBox.textContent ?? '', text),
    rect: { left: box.left, top: box.top, bottom: box.bottom, width: box.width },
    key: highlightKeyFor(startBox),
    start,
    end,
  }
}

/**
 * The selection worth offering a toolbar for. It only appears for text the app
 * marked selectable, and it steps aside on scroll, Escape or an outside tap.
 */
export function useTextSelectionToolbar(): TextSelection | null {
  const [info, setInfo] = useState<TextSelection | null>(null)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const inToolbar = (target: EventTarget | null) =>
      elementOf(target as Node)?.closest('[data-selection-toolbar]') != null
    const evaluate = (event?: Event) => {
      if (event && inToolbar(event.target)) return
      setInfo(read())
    }
    const debounced = () => {
      clearTimeout(timer)
      timer = setTimeout(evaluate, DEBOUNCE_MS)
    }
    const hide = () => setInfo(null)
    const onPointerDown = (event: PointerEvent) => {
      const target = elementOf(event.target as Node)
      if (target?.closest('[data-selectable], [data-selection-toolbar]')) return
      hide()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide()
    }
    const onContextMenu = (event: MouseEvent) => {
      const target = elementOf(event.target as Node)
      if (target?.closest('[data-selectable]')) event.preventDefault()
    }

    document.addEventListener('selectionchange', debounced)
    document.addEventListener('pointerup', evaluate)
    document.addEventListener('touchend', evaluate)
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('contextmenu', onContextMenu)
    window.addEventListener('scroll', hide, { capture: true, passive: true })

    return () => {
      clearTimeout(timer)
      document.removeEventListener('selectionchange', debounced)
      document.removeEventListener('pointerup', evaluate)
      document.removeEventListener('touchend', evaluate)
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('contextmenu', onContextMenu)
      window.removeEventListener('scroll', hide, { capture: true } as EventListenerOptions)
    }
  }, [])

  return info
}
