import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy, Sparkle } from '@phosphor-icons/react'
import { motion } from 'framer-motion'
import { useMatch } from 'react-router-dom'
import { copyText } from '../import/copyText'
import { AiDialog } from '../ai/AiDialog'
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

/** Copy, or ask Gemini to explain, whatever the reader just highlighted. */
export function SelectionToolbar() {
  const info = useTextSelectionToolbar()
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
        className="btn btn-outline gap-1.5 px-3 text-sm"
        onClick={() => void copyText(info.text).then((ok) => setCopied(ok))}
      >
        {copied ? <Check size={16} weight="bold" /> : <Copy size={16} />}
        {copied ? 'Copied' : 'Copy'}
      </button>
      <button
        type="button"
        className="btn btn-primary gap-1.5 px-3 text-sm"
        onClick={generate}
      >
        <Sparkle size={16} weight="bold" />
        Generate meaning
      </button>
    </motion.div>,
    document.body,
  )
}
