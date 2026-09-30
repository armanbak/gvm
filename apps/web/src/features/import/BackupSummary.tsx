import { FileArrowUp, WarningCircle } from '@phosphor-icons/react'
import type { ImportMode } from '@wortschatz/shared'

export interface BackupSummary {
  words: number
  categories: number
  sections: number
  date: string | null
}

interface BackupSummaryCardProps {
  summary: BackupSummary
  fileName: string | null
  mode: ImportMode
  busy: boolean
  error: string | null
  onMerge: () => void
  onReplace: () => void
}

const unit = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** What is in the file and the one button that applies the chosen mode. */
export function BackupSummaryCard({
  summary,
  fileName,
  mode,
  busy,
  error,
  onMerge,
  onReplace,
}: BackupSummaryCardProps) {
  return (
    <div className="card">
      <p className="text-md font-semibold">
        {unit(summary.words, 'word', 'words')} ·{' '}
        {unit(summary.categories, 'category', 'categories')} ·{' '}
        {unit(summary.sections, 'section', 'sections')}
      </p>
      <p className="muted-label mt-1">
        {fileName ? `${fileName} · ` : ''}
        Exported {summary.date ?? 'at an unknown time'}
      </p>

      {error && (
        <p role="alert" className="field-error mt-2 flex items-center gap-2">
          <WarningCircle size={16} />
          {error}
        </p>
      )}

      {mode === 'merge' ? (
        <button
          type="button"
          className="btn btn-primary mt-3 w-full"
          disabled={busy}
          onClick={onMerge}
        >
          Review {unit(summary.words, 'word', 'words')} to merge
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-danger mt-3 w-full"
          disabled={busy}
          onClick={onReplace}
        >
          <FileArrowUp size={18} weight="bold" />
          Replace everything
        </button>
      )}
    </div>
  )
}
