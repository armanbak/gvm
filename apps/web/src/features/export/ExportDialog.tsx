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

/** One dialog for every export: same file, different scope, two formats. */
export function ExportDialog({ open, onOpenChange, query, format = 'backup' }: ExportDialogProps) {
  const [fetchExport, state] = useLazyExportLibraryQuery()
  const [chosen, setChosen] = useState<ExportFormat>(format)
  const [saved, setSaved] = useState<string | null>(null)
  const { scope, id, ids } = query

  useEffect(() => {
    if (!open) return
    setSaved(null)
    setChosen(format)
    void fetchExport({ scope, id, ids }, true)
  }, [open, format, fetchExport, scope, id, ids])

  function download(): void {
    if (!state.data) return
    const body = exportBody(state.data, chosen)
    saveFile(body.name, body.mime, body.content)
    setSaved(body.name)
  }

  const busy = state.isLoading
  const words = state.data ? countWrapperWords(state.data) : 0

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(480px,94vw)] -translate-x-1/2 -translate-y-1/2 rounded-card border border-border bg-surface p-5 shadow-card focus:outline-none">
          <Dialog.Title className="text-lg font-bold">Export</Dialog.Title>
          <Dialog.Description className="mt-1 text-base text-muted">
            {chosen === 'backup'
              ? 'Every category, section, meaning and example — ready to restore on another profile.'
              : 'One row per word, with the section and category it belongs to.'}
          </Dialog.Description>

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
            {state.error && (
              <p className="field-error">
                {messageFor(state.error, 'That export could not be read.')}
              </p>
            )}
            {state.data && !busy && (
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
            <button
              type="button"
              className="btn btn-outline flex-1"
              onClick={() => onOpenChange(false)}
            >
              Close
            </button>
            <button
              type="button"
              className="btn btn-primary flex-1"
              disabled={!state.data || busy}
              onClick={download}
            >
              <DownloadSimple size={18} weight="bold" />
              Download
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
