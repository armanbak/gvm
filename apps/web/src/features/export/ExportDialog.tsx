import { useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { DownloadSimple } from '@phosphor-icons/react'
import { countWrapperWords, type ExportQuery } from '@wortschatz/shared'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { Spinner } from '../../components/ui/Spinner'
import { messageFor } from '../account/apiError'
import { useLazyExportLibraryQuery } from '../api/apiSlice'
import { exportBody, saveFile, type ExportFormat } from './exportDownload'

interface ExportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  query: ExportQuery
  /** Preselects the format, so Settings can offer "CSV" and "backup" directly. */
  format?: ExportFormat
}

const FORMATS: { value: ExportFormat; label: string }[] = [
  { value: 'backup', label: 'Backup (JSON)' },
  { value: 'words', label: 'Spreadsheet (CSV)' },
]

type ScopeChoice = 'view' | 'entire'

const SCOPE_OPTIONS: { value: ScopeChoice; label: string }[] = [
  { value: 'view', label: 'This view only' },
  { value: 'entire', label: 'Entire library' },
]

/**
 * The dialog frame; the body only mounts while open so every opening starts
 * with a fresh scope and format instead of the previous session's choices.
 */
export function ExportDialog({ open, onOpenChange, query, format = 'backup' }: ExportDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        {open && (
          <ExportDialogBody query={query} format={format} onClose={() => onOpenChange(false)} />
        )}
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface ExportDialogBodyProps {
  query: ExportQuery
  format: ExportFormat
  onClose: () => void
}

/** One dialog for every export: same file, two scopes, two formats. */
function ExportDialogBody({ query, format, onClose }: ExportDialogBodyProps) {
  const [fetchExport, state] = useLazyExportLibraryQuery()
  const [chosen, setChosen] = useState<ExportFormat>(format)
  const [scopeChoice, setScopeChoice] = useState<ScopeChoice>('view')
  const [saved, setSaved] = useState<string | null>(null)
  const { scope, id, ids } = query

  // Library callers already export everything, so they get no picker.
  const scoped = scope !== 'library'
  const effective: ExportQuery =
    scoped && scopeChoice === 'entire' ? { scope: 'library' } : { scope, id, ids }
  // The payload belongs to the query that produced it: while a scope switch
  // is still flying, the old bytes must not be downloadable.
  const effectiveKey = JSON.stringify(effective)
  const dataKey = state.originalArgs ? JSON.stringify(state.originalArgs) : null
  const fresh = !state.isFetching && state.data !== undefined && dataKey === effectiveKey

  useEffect(() => {
    void fetchExport(effective, true)
    // Re-runs only when the effective query changes identity (see effectiveKey).
  }, [fetchExport, effectiveKey])

  function download(): void {
    if (!fresh || !state.data) return
    const body = exportBody(state.data, chosen)
    saveFile(body.name, body.mime, body.content)
    setSaved(body.name)
  }

  const busy = state.isFetching
  const words = fresh && state.data ? countWrapperWords(state.data) : 0

  return (
    <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(480px,94vw)] -translate-x-1/2 -translate-y-1/2 rounded-card border border-border bg-surface p-5 shadow-card focus:outline-none">
      <Dialog.Title className="text-lg font-bold">Export</Dialog.Title>
      <Dialog.Description className="mt-1 text-base text-muted">
        {chosen === 'backup'
          ? scopeChoice === 'entire' && scoped
            ? 'Every category, section, meaning and example — importing it restores the whole library.'
            : 'Every category, section, meaning and example — ready to restore on another profile.'
          : 'One row per word, with the section and category it belongs to.'}
      </Dialog.Description>

      {scoped && (
        <div className="mt-4">
          <SegmentedControl
            name="export-scope"
            label="What to export"
            options={SCOPE_OPTIONS}
            value={scopeChoice}
            onChange={setScopeChoice}
          />
        </div>
      )}

      <div className="mt-4">
        <SegmentedControl
          name="export-format"
          label="File format"
          options={FORMATS}
          value={chosen}
          onChange={setChosen}
        />
      </div>

      <div className="mt-3 min-h-6" role="status">
        {busy && (
          <p className="flex items-center gap-2 text-base text-muted">
            <Spinner size={16} />
            Reading your library…
          </p>
        )}
        {state.error && !busy && (
          <p className="field-error">{messageFor(state.error, 'That export could not be read.')}</p>
        )}
        {fresh && !busy && (
          <p className="text-base text-muted">
            {words} {words === 1 ? 'word' : 'words'} ready.
          </p>
        )}
        {saved && (
          <p className="text-base text-success">
            Downloaded <span className="font-semibold">{saved}</span>.
          </p>
        )}
      </div>

      <div className="mt-5 flex gap-2">
        <button type="button" className="btn btn-outline flex-1" onClick={onClose}>
          Close
        </button>
        <button
          type="button"
          className="btn btn-primary flex-1"
          disabled={!fresh || busy}
          onClick={download}
        >
          <DownloadSimple size={18} weight="bold" />
          Download
        </button>
      </div>
    </Dialog.Content>
  )
}
