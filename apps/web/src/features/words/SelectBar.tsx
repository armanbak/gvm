import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Star, Trash, X } from '@phosphor-icons/react'
import type { BulkWordsAction, Category, Section } from '@wortschatz/shared'
import { SectionPicker } from './SectionPicker'

interface SelectBarProps {
  count: number
  total: number
  busy: boolean
  status: string | null
  categories: Category[]
  sections: Section[]
  onRun: (action: BulkWordsAction['action']) => void
  onMove: (sectionId: string) => void
  onDelete: () => void
  onSelectAll: () => void
  onClear: () => void
}

function actionButton(label: string, onClick: () => void, disabled: boolean) {
  return (
    <button
      type="button"
      className="btn btn-soft min-h-10 shrink-0 px-3 text-sm"
      onClick={onClick}
      disabled={disabled}
    >
      {label}
    </button>
  )
}

/** Bottom action bar while the Library is in select mode. */
export function SelectBar({
  count,
  total,
  busy,
  status,
  categories,
  sections,
  onRun,
  onMove,
  onDelete,
  onSelectAll,
  onClear,
}: SelectBarProps) {
  const none = count === 0
  const all = count === total
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-surface px-3 py-2 shadow-card md:bottom-4 md:mx-auto md:w-[min(760px,calc(100vw-3rem))] md:rounded-card md:border">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold" role="status">
          {status ?? `${count} of ${total} selected`}
        </p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="btn btn-ghost min-h-9 px-2 text-sm"
            onClick={onSelectAll}
          >
            {all ? 'None' : 'All'}
          </button>
          <button
            type="button"
            className="icon-btn h-9 w-9"
            aria-label="Leave select mode"
            onClick={onClear}
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          className="btn btn-soft min-h-10 shrink-0 px-3 text-sm"
          onClick={() => onRun('markImportant')}
          disabled={none || busy}
        >
          <Star size={16} weight="fill" />
          Star
        </button>
        {actionButton('Unstar', () => onRun('unmarkImportant'), none || busy)}
        {actionButton('Known', () => onRun('markKnown'), none || busy)}
        {actionButton('Learning', () => onRun('markUnknown'), none || busy)}
        <button
          type="button"
          className="btn btn-soft min-h-10 shrink-0 px-3 text-sm"
          onClick={() => setMoveOpen(true)}
          disabled={none || busy || sections.length === 0}
        >
          Move…
        </button>
        <button
          type="button"
          className="btn btn-danger min-h-10 shrink-0 px-3 text-sm"
          onClick={() => setConfirmOpen(true)}
          disabled={none || busy}
        >
          <Trash size={16} />
          Delete
        </button>
      </div>

      <ConfirmDelete
        open={confirmOpen}
        count={count}
        onOpenChange={setConfirmOpen}
        onConfirm={() => {
          setConfirmOpen(false)
          onDelete()
        }}
      />

      <SectionPicker
        open={moveOpen}
        categories={categories}
        sections={sections}
        onOpenChange={setMoveOpen}
        onPick={(sectionId) => {
          setMoveOpen(false)
          onMove(sectionId)
        }}
      />
    </div>
  )
}

function ConfirmDelete({
  open,
  count,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  count: number
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Content
          role="alertdialog"
          className="fixed left-1/2 top-1/2 z-50 w-[min(420px,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-card border border-border bg-surface p-5 shadow-card focus:outline-none"
        >
          <Dialog.Title className="text-lg font-bold">Delete {count} words?</Dialog.Title>
          <Dialog.Description className="mt-2 text-base text-muted">
            This removes them from your library and from every section. It cannot be undone.
          </Dialog.Description>
          <div className="mt-5 flex gap-2">
            <button
              type="button"
              className="btn btn-outline flex-1"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </button>
            <button type="button" className="btn btn-danger flex-1" onClick={onConfirm}>
              Delete
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
