import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy, Highlighter, Sparkle } from '@phosphor-icons/react'
import { motion } from 'framer-motion'
import { useMatch } from 'react-router-dom'
import { copyText } from '../import/copyText'
import { AiDialog } from '../ai/AiDialog'
import {
  addHighlight,
  applyHighlights,
  highlightsIn,
  removeHighlights,
  useHighlightPainter,
} from './highlights'
import { useTextSelectionToolbar, type TextSelection } from './useTextSelectionToolbar'

const EDGE = 8

function place(
  rect: TextSelection['rect'],
  width: number,
  height: number,
): { left: number; top: number } {
  const left = Math.min(
    Math.max(rect.left + rect.width / 2 - width / 2, EDGE),
    Math.max(window.innerWidth - width - EDGE, EDGE),
  )
  const above = rect.top - height - EDGE
  return { left, top: above >= EDGE ? above : rect.bottom + EDGE }
}

/** Copy, highlight, or ask Gemini to explain whatever the reader selected. */
export function SelectionToolbar() {
  const info = useTextSelectionToolbar()
  useHighlightPainter()
  const match = useMatch('/library/section/:sectionId')
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const [tick, setTick] = useState(0)
  const [copied, setCopied] = useState(false)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<{ text: string; context: string } | null>(null)

  // Re-measured whenever the selection moves or the toolbar itself changes width.
  useLayoutEffect(() => {
    const node = ref.current
    if (!info) {
      setPos(null)
      return
    }
    if (!node) return
    const box = node.getBoundingClientRect()
    setPos(place(info.rect, box.width, box.height))
  }, [info, copied, tick])

  useEffect(() => {
    if (!info) return
    const onResize = () => setTick((value) => value + 1)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [info])

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  const generate = useCallback(() => {
    if (!info) return
    setDraft({ text: info.text, context: info.context })
    setOpen(true)
  }, [info])

  const toggleHighlight = useCallback(() => {
    if (!info) return
    const existing = highlightsIn(info.key, info.start, info.end)
    if (existing.length) {
      removeHighlights(existing.map((record) => record.id))
    } else {
      addHighlight({ key: info.key, start: info.start, end: info.end, text: info.text })
    }
    applyHighlights()
    // The mark itself is the feedback; drop the selection so it is visible.
    window.getSelection()?.removeAllRanges()
  }, [info])

  const stop = (event: React.PointerEvent | React.MouseEvent) => event.preventDefault()

  if (open && draft) {
    return (
      <AiDialog
        open
        onOpenChange={setOpen}
        mode="save"
        task="meaning_for_selection"
        initial={draft.text}
        context={draft.context}
        saveLabel="Save to section"
        sectionIds={match?.params.sectionId ? [match.params.sectionId] : []}
        onSaved={() => setDraft(null)}
      />
    )
  }
  if (!info) return null

  const active = highlightsIn(info.key, info.start, info.end)

  return createPortal(
    <motion.div
      ref={ref}
      data-selection-toolbar
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.12 }}
      onPointerDown={stop}
      onMouseDown={stop}
      className="fixed z-[45] flex items-center gap-1 rounded-control border border-border bg-surface p-1 shadow-card"
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden' }}
      role="toolbar"
      aria-label="Selection"
    >
      <button
        type="button"
        className="btn btn-outline px-3 text-sm"
        aria-label={copied ? 'Copied' : 'Copy'}
        title={copied ? 'Copied' : 'Copy'}
        onClick={() => void copyText(info.text).then((ok) => setCopied(ok))}
      >
        {copied ? <Check size={16} weight="bold" /> : <Copy size={16} />}
      </button>
      <button
        type="button"
        className="btn btn-outline px-3 text-sm"
        aria-label={active.length ? 'Remove highlight' : 'Highlight'}
        title={active.length ? 'Remove highlight' : 'Highlight'}
        aria-pressed={active.length > 0}
        onClick={toggleHighlight}
      >
        <Highlighter size={16} weight={active.length ? 'fill' : 'regular'} />
      </button>
      <button
        type="button"
        className="btn btn-primary px-3 text-sm"
        aria-label="Generate meaning"
        title="Generate meaning"
        onClick={generate}
      >
        <Sparkle size={16} weight="bold" />
      </button>
    </motion.div>,
    document.body,
  )
}
