import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  BookmarkSimple,
  Check,
  Copy,
  Highlighter,
  Translate,
  X,
} from '@phosphor-icons/react'
import { motion } from 'framer-motion'
import { useMatch } from 'react-router-dom'
import { copyText } from '../import/copyText'
import { topLayerTarget } from '../../lib/topLayer'
import { AiDialog } from '../ai/AiDialog'
import { useGeneratePersianOnlyMutation, useTranslateTextMutation } from '../api/apiSlice'
import {
  addHighlight,
  applyHighlights,
  highlightsIn,
  removeHighlights,
  useHighlightPainter,
} from './highlights'
import { useTextSelectionToolbar, type TextSelection } from './useTextSelectionToolbar'

const EDGE = 8
/** A little air between the selection and the floating card. */
const GAP = 8

interface Translation {
  loading: boolean
  text: string | null
  note: string | null
  error: string | null
}

/**
 * Places the card next to the selection, fully inside the viewport. The
 * previous version clamped only horizontally, so a selection near the bottom
 * of the screen pushed the card under the bottom bar or off-screen entirely.
 */
function place(
  rect: TextSelection['rect'],
  width: number,
  height: number,
): { left: number; top: number } {
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const maxLeft = Math.max(viewportWidth - width - EDGE, EDGE)
  const left = Math.min(Math.max(rect.left + rect.width / 2 - width / 2, EDGE), maxLeft)

  const above = rect.top - height - GAP
  const below = rect.bottom + GAP
  const maxTop = Math.max(viewportHeight - height - EDGE, EDGE)
  const top = above >= EDGE ? above : below

  return { left, top: Math.min(Math.max(top, EDGE), maxTop) }
}

/** Copy, highlight, translate, or save whatever the reader selected. */
export function SelectionToolbar() {
  const info = useTextSelectionToolbar()
  useHighlightPainter()
  const match = useMatch('/library/section/:sectionId')
  const ref = useRef<HTMLDivElement>(null)
  const requestId = useRef(0)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const [tick, setTick] = useState(0)
  const [copied, setCopied] = useState(false)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<{ text: string; context: string } | null>(null)
  const [translation, setTranslation] = useState<Translation | null>(null)
  const [translateText] = useTranslateTextMutation()
  const [translateWord] = useGeneratePersianOnlyMutation()

  const selectionKey = info ? `${info.key}:${info.start}:${info.end}` : null

  // A new selection is a new question; never show the old answer next to it.
  useEffect(() => {
    requestId.current += 1
    setTranslation(null)
  }, [selectionKey])

  // Re-measured whenever the selection moves or the card changes size.
  useLayoutEffect(() => {
    const node = ref.current
    if (!info) {
      setPos(null)
      return
    }
    if (!node) return
    const box = node.getBoundingClientRect()
    setPos(place(info.rect, box.width, box.height))
  }, [info, copied, translation, tick])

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

  const openDialog = useCallback(() => {
    if (!info) return
    setDraft({ text: info.text, context: info.context })
    setOpen(true)
  }, [info])

  const translate = useCallback(async () => {
    if (!info) return
    const id = requestId.current + 1
    requestId.current = id
    setTranslation({ loading: true, text: null, note: null, error: null })
    try {
      // A word or short phrase is a meaning question; a full sentence is a
      // translation question. The lite meaning path answers in about a second.
      const wordCount = info.text.trim().split(/\s+/).length
      if (wordCount > 3) {
        const answer = await translateText({ text: info.text }).unwrap()
        if (requestId.current !== id) return
        setTranslation({
          loading: false,
          text: answer.translation.translation,
          note: answer.translation.note,
          error: null,
        })
      } else {
        const answer = await translateWord({
          selection: info.text,
          context: info.context,
        }).unwrap()
        if (requestId.current !== id) return
        setTranslation({
          loading: false,
          text: answer.persian,
          note: answer.persianNote ?? null,
          error: null,
        })
      }
    } catch {
      if (requestId.current !== id) return
      setTranslation({
        loading: false,
        text: null,
        note: null,
        error: 'Übersetzung fehlgeschlagen. Versuch es noch einmal.',
      })
    }
  }, [info, translateText, translateWord])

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
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) setDraft(null)
        }}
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
      className="fixed z-[45] max-h-[min(70vh,calc(100dvh-16px))] overflow-y-auto rounded-control border border-border bg-surface p-1 shadow-card"
      style={{
        left: pos?.left ?? 0,
        top: pos?.top ?? 0,
        maxWidth: 'min(26rem, calc(100vw - 16px))',
        visibility: pos ? 'visible' : 'hidden',
      }}
      role="toolbar"
      aria-label="Selection"
    >
      <div className="flex items-center gap-1">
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
          aria-label="Translate selection"
          title="Translate selection"
          disabled={translation?.loading}
          onClick={() => void translate()}
        >
          <Translate size={16} weight="bold" />
        </button>
        <button
          type="button"
          className="btn btn-outline px-3 text-sm"
          aria-label="Save with AI"
          title="Save with AI"
          onClick={openDialog}
        >
          <BookmarkSimple size={16} weight="bold" />
        </button>
      </div>

      {translation && (
        <div className="mt-1 rounded-control border border-border bg-surface-2 p-2">
          <div className="flex items-start justify-between gap-2">
            <p className="muted-label">Persisch</p>
            <button
              type="button"
              className="icon-btn h-7 w-7"
              aria-label="Close translation"
              onClick={() => setTranslation(null)}
            >
              <X size={14} />
            </button>
          </div>
          {translation.loading && <p className="text-sm text-muted">Wird übersetzt …</p>}
          {translation.error && <p className="text-sm text-danger">{translation.error}</p>}
          {translation.text && (
            <p className="fa whitespace-pre-wrap break-words text-text" dir="rtl">
              {translation.text}
            </p>
          )}
          {translation.note && (
            <p
              className="fa mt-1 whitespace-pre-wrap break-words border-t border-border pt-1 text-sm text-muted"
              dir="rtl"
            >
              {translation.note}
            </p>
          )}
        </div>
      )}
    </motion.div>,
    topLayerTarget() ?? document.body,
  )
}
