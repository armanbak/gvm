import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import * as Dialog from '@radix-ui/react-dialog'
import { CheckCircle, WarningCircle } from '@phosphor-icons/react'
import type { CommitResult, ImportChoice, ExportEntry, ImportInput, ImportPlacement, ImportTarget } from '@wortschatz/shared'
import { entryFileKey, exportEntrySchema } from '@wortschatz/shared'
import { isMissingSectionError, messageFor } from '../account/apiError'
import { useImportCommitMutation, useListExistingWordsQuery } from '../api/apiSlice'
import { EditEntryDialog } from './EditEntryDialog'
import { DUPLICATE_CHOICES, ReviewRowItem } from './ReviewRow'
import {
  buildRows,
  existingCount,
  mergePlacements,
  mergeReviewRows,
  movePlacements,
  pendingCount,
  pendingRows,
  refreshEntry,
  setAllSelected,
  setChoice,
  setChoiceForExisting,
  setSelected,
  toItems,
  type DuplicateChoice,
  type ReviewRow,
} from './reviewState'

interface ReviewScreenProps {
  input: ImportInput
  /** Optional section everything is additionally filed into on commit. */
  target?: ImportTarget
  /** Called once the batch has been written, so the panel can drop its raw input. */
  onImported: () => void
  /** Called when the reader wants to start over, so the panel can drop everything. */
  onReset: () => void
}

function countLine(result: CommitResult): string {
  const parts = [
    `${result.added} added`,
    `${result.replaced} replaced`,
    `${result.skipped} skipped`,
    `${result.linked} linked`,
  ]
  return parts.join(' · ')
}

/** What was parsed, checked against the library, and written in one commit. */
export function ReviewScreen({ input, target, onImported, onReset }: ReviewScreenProps) {
  const navigate = useNavigate()
  const existing = useListExistingWordsQuery()
  const [commit, commitState] = useImportCommitMutation()
  const [rows, setRows] = useState<ReviewRow[] | null>(null)
  const [editKey, setEditKey] = useState<string | null>(null)
  const [result, setResult] = useState<CommitResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [targetGone, setTargetGone] = useState(false)
  // Working copy of folder placements: regenerates and edits re-derive row
  // keys, so lookups must follow the new keys or words land library-only.
  const [placements, setPlacements] = useState<Record<string, ImportPlacement[]>>(
    () => input.placements,
  )

  const ready = existing.isSuccess || Boolean(existing.error)
  const existingWords = existing.data?.words ?? []
  useEffect(() => {
    if (!ready) return
    // Merge, don't replace: an explicit retry appends new entries while the
    // rows the user already reviewed (checks, choices, edits) stay intact.
    setRows((prev) =>
      prev === null ? buildRows(input.entries, existingWords) : mergeReviewRows(prev, input.entries, existingWords),
    )
    setPlacements((prev) => mergePlacements(prev, input.placements))
  }, [ready, input, existing.data])

  const chosen = rows ? pendingCount(rows) : 0
  const total = rows?.length ?? 0
  const duplicates = rows ? existingCount(rows) : 0
  // Uniform when every duplicate row agrees, otherwise the Mixed placeholder.
  const duplicateChoices = rows ? rows.filter((row) => row.existingId).map((row) => row.choice) : []
  const bulkChoice =
    duplicateChoices.length > 0 && duplicateChoices.every((choice) => choice === duplicateChoices[0])
      ? (duplicateChoices[0] as DuplicateChoice)
      : ''

  async function run(): Promise<void> {
    if (!rows || chosen === 0) return
    setError(null)
    setTargetGone(false)
    // Edits happen free-text: catch broken rows here with their names instead
    // of letting one empty field fail the whole atomic commit opaquely.
    const pending = rows.filter((row) => row.selected && row.choice !== 'skip')
    const broken = pending.flatMap((row) => {
      const parsed = exportEntrySchema.safeParse(row.entry)
      if (parsed.success) return []
      const reason = parsed.error.issues[0]?.message ?? 'This entry is invalid.'
      return [`${row.entry.lemma || 'Untitled'}: ${reason}`]
    })
    if (broken.length > 0) {
      setError(
        `Fix ${broken.length === 1 ? 'this word' : 'these words'} before importing: ${broken.slice(0, 3).join(' · ')}${broken.length > 3 ? ' · …' : ''}`,
      )
      return
    }
    const items = toItems(rows, placements)
    try {
      const written = await commit({
        items,
        ...(target ? { target } : {}),
      }).unwrap()
      setResult(written)
      onImported()
    } catch (err) {
      // The target section vanished mid-flight: commit library-only instead
      // of failing the whole import, and say so explicitly.
      if (target && isMissingSectionError(err)) {
        try {
          const written = await commit({ items }).unwrap()
          setResult(written)
          setTargetGone(true)
          onImported()
          return
        } catch {
          // Fall through to the regular error below.
        }
      }
      setError(messageWithIssues(err, 'Those words could not be saved.'))
    }
  }

  /** Turns server issue paths (`items.3.…`) back into the row names the user sees. */
  function messageWithIssues(err: unknown, fallback: string): string {
    const data = (err as { data?: Record<string, unknown> }).data
    const issues = Array.isArray(data?.['issues'])
      ? (data?.['issues'] as { path?: unknown; message?: unknown }[])
      : []
    if (issues.length === 0 || !rows) return messageFor(err, fallback)
    const pending = pendingRows(rows)
    const named = issues.slice(0, 3).map((issue) => {
      const message = typeof issue.message === 'string' ? issue.message : 'Invalid entry.'
      const match = typeof issue.path === 'string' ? /items\.(\d+)/.exec(issue.path) : null
      const entry = match ? pending[Number(match[1])]?.entry : undefined
      return entry ? `${entry.lemma || 'Untitled'}: ${message}` : message
    })
    return `Import failed: ${named.join(' · ')}${issues.length > 3 ? ' · …' : ''}`
  }

  const editing = rows?.find((row) => row.key === editKey)?.entry ?? null

  if (!rows) {
    return <p className="py-6 text-center text-base text-muted">Loading your library…</p>
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="muted-label" role="status">
          {chosen} of {total} {total === 1 ? 'word' : 'words'} will be imported
        </p>
        <div className="flex gap-1">
          <button
            type="button"
            className="btn btn-ghost min-h-9 px-2 text-sm"
            onClick={() => setRows(setAllSelected(rows, true))}
          >
            All
          </button>
          <button
            type="button"
            className="btn btn-ghost min-h-9 px-2 text-sm"
            onClick={() => setRows(setAllSelected(rows, false))}
          >
            None
          </button>
        </div>
      </div>

      {duplicates > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label className="muted-label" htmlFor="bulk-duplicate-choice">
            For all {duplicates} {duplicates === 1 ? 'duplicate' : 'duplicates'}
          </label>
          <div className="w-full sm:w-64">
            <select
              id="bulk-duplicate-choice"
              className="field"
              value={bulkChoice}
              onChange={(event) =>
                setRows(setChoiceForExisting(rows, event.target.value as DuplicateChoice))
              }
            >
              {bulkChoice === '' && <option value="">Mixed…</option>}
              {DUPLICATE_CHOICES.map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <ul className="space-y-2">
        {rows.map((row) => (
          <ReviewRowItem
            key={row.key}
            row={row}
            onSelected={(selected) => setRows(setSelected(rows, row.key, selected))}
            onChoice={(choice: ImportChoice) => setRows(setChoice(rows, row.key, choice))}
            onEntry={(entry: ExportEntry) => {
              setRows(refreshEntry(rows, row.key, entry, existingWords))
              setPlacements((prev) =>
                movePlacements(prev, entryFileKey(row.entry), entryFileKey(entry)),
              )
            }}
            onEdit={() => setEditKey(row.key)}
          />
        ))}
      </ul>

      {error && (
        <p role="alert" className="field-error mt-3 flex items-center gap-2">
          <WarningCircle size={16} />
          {error}
        </p>
      )}

      <div className="sticky above-nav z-30 mt-4 flex gap-2">
        <button type="button" className="btn btn-outline flex-1" onClick={onReset}>
          Start over
        </button>
        <button
          type="button"
          className="btn btn-primary flex-1"
          disabled={commitState.isLoading || chosen === 0}
          onClick={() => void run()}
        >
          {commitState.isLoading
            ? 'Importing…'
            : `Import ${chosen} ${chosen === 1 ? 'word' : 'words'}`}
        </button>
      </div>

      <EditEntryDialog
        entry={editing}
        onOpenChange={(open) => {
          if (!open) setEditKey(null)
        }}
        onSave={(entry) => {
          if (editKey) {
            setRows(refreshEntry(rows, editKey, entry, existingWords))
            if (editing) {
              setPlacements((prev) =>
                movePlacements(prev, entryFileKey(editing), entryFileKey(entry)),
              )
            }
          }
          setEditKey(null)
        }}
      />

      <Dialog.Root open={result !== null}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(440px,94vw)] -translate-x-1/2 -translate-y-1/2 rounded-card border border-border bg-surface p-5 shadow-card focus:outline-none">
            <Dialog.Title className="text-lg font-bold">Import finished</Dialog.Title>
            <Dialog.Description className="mt-2 flex items-start gap-2 text-base text-muted">
              <CheckCircle size={18} className="mt-0.5 shrink-0 text-success" />
              <span>{result ? countLine(result) : ''}</span>
            </Dialog.Description>
            {targetGone && (
              <p className="mt-2 text-base text-muted">
                The target section no longer exists, so the words went to your library only.
              </p>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              {result?.sectionId && (
                <button
                  type="button"
                  className="btn btn-outline flex-1"
                  onClick={() => navigate(`/library/section/${result.sectionId}`)}
                >
                  Go to section
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary flex-1"
                onClick={() => {
                  setResult(null)
                  onReset()
                }}
              >
                Import more
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}
