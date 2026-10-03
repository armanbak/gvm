import { useState } from 'react'
import { Trash, X } from '@phosphor-icons/react'
import type { BulkWordsAction, Category, Section } from '@wortschatz/shared'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { SectionPicker } from './SectionPicker'

interface SelectBarProps {
  count: number
  total: number
  /** Every word in scope is checked (all pages loaded, all ids selected). */
  allSelected: boolean
  /** loadAll is fetching the remaining pages for select-all. */
  selectingAll?: boolean
  busy: boolean
  status: string | null
  categories: Category[]
  sections: Section[]
  /** Only set when the list is scoped to one section; gates Smart delete. */
  currentSectionId?: string
  /** Only set when the list is scoped to one category; also gates Smart delete. */
  currentCategoryId?: string
  /** Sections every selected word already lives in: shown disabled. */
  disabledSectionIds?: string[]
  onRun: (action: BulkWordsAction['action']) => void
  onMove: (sectionId: string) => void
  onCopy: (sectionIds: string[]) => void
  onSmartDelete: () => void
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
  allSelected,
  selectingAll = false,
  busy,
  status,
  categories,
  sections,
  currentSectionId,
  currentCategoryId,
  disabledSectionIds = [],
  onRun,
  onMove,
  onCopy,
  onSmartDelete,
  onDelete,
  onSelectAll,
  onClear,
}: SelectBarProps) {
  const none = count === 0
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [smartConfirmOpen, setSmartConfirmOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)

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
            disabled={selectingAll}
            onClick={onSelectAll}
          >
            {selectingAll ? 'Selecting…' : allSelected ? 'None' : 'All'}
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
        {actionButton('Unstar', () => onRun('unmarkImportant'), none || busy)}
        {actionButton('Learning', () => onRun('markUnknown'), none || busy)}
        {(currentSectionId || currentCategoryId) && (
          <button
            type="button"
            className="btn btn-soft min-h-10 shrink-0 px-3 text-sm"
            onClick={() => setMoveOpen(true)}
            disabled={none || busy || sections.length === 0}
          >
            Move
          </button>
        )}
        <button
          type="button"
          className="btn btn-soft min-h-10 shrink-0 px-3 text-sm"
          onClick={() => setCopyOpen(true)}
          disabled={none || busy || sections.length === 0}
        >
          Copy
        </button>
        {(currentSectionId || currentCategoryId) && (
          <button
            type="button"
            className="btn btn-soft min-h-10 shrink-0 px-3 text-sm"
            onClick={() => setSmartConfirmOpen(true)}
            disabled={none || busy}
          >
            Smart delete
          </button>
        )}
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

      <ConfirmDialog
        open={confirmOpen}
        title={`Delete ${count} words?`}
        description="This removes them from your library and from every section. It cannot be undone."
        confirmLabel="Delete"
        busy={busy}
        onOpenChange={setConfirmOpen}
        onConfirm={() => {
          setConfirmOpen(false)
          onDelete()
        }}
      />

      <ConfirmDialog
        open={smartConfirmOpen}
        title={`Smart delete ${count} words?`}
        description={
          currentCategoryId
            ? 'Words that also live outside this category are only removed from its sections. The rest are deleted everywhere. It cannot be undone.'
            : 'Words that also live in other sections are only removed from this section. The rest are deleted everywhere. It cannot be undone.'
        }
        confirmLabel="Smart delete"
        busy={busy}
        onOpenChange={setSmartConfirmOpen}
        onConfirm={() => {
          setSmartConfirmOpen(false)
          onSmartDelete()
        }}
      />

      <SectionPicker
        open={moveOpen}
        categories={categories}
        sections={sections}
        disabledSectionIds={disabledSectionIds}
        onOpenChange={setMoveOpen}
        onPick={(sectionId) => {
          setMoveOpen(false)
          onMove(sectionId)
        }}
      />

      <SectionPicker
        open={copyOpen}
        title="Copy to sections"
        categories={categories}
        sections={sections}
        disabledSectionIds={disabledSectionIds}
        onOpenChange={setCopyOpen}
        onPickMultiple={(sectionIds) => {
          setCopyOpen(false)
          onCopy(sectionIds)
        }}
      />
    </div>
  )
}
