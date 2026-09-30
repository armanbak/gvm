import { useRef, useState } from 'react'
import { FileArrowUp } from '@phosphor-icons/react'
import {
  wortschatzExportSchema,
  type ExportWrapper,
  type ImportInput,
  type ImportMode,
  type ParseIssue,
} from '@wortschatz/shared'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { TextArea } from '../../components/ui/FormField'
import { TypeToConfirmDialog } from '../../components/ui/TypeToConfirmDialog'
import { messageFor } from '../account/apiError'
import { useImportBackupMutation, useImportRestoreMutation } from '../api/apiSlice'
import { BackupSummaryCard, type BackupSummary } from './BackupSummary'
import { ErrorList } from './ErrorList'
import { readJson, parseBackupFile } from './backupFile'
import { ReviewScreen } from './ReviewScreen'

const EMPTY_SUMMARY: BackupSummary = { words: 0, categories: 0, sections: 0, date: null }

/** Restore a backup, current file or the older one, merging or replacing. */
export function BackupPanel() {
  const [importBackup, backupState] = useImportBackupMutation()
  const [restore, restoreState] = useImportRestoreMutation()
  const fileInput = useRef<HTMLInputElement>(null)

  const [text, setText] = useState('')
  const [fileName, setFileName] = useState<string | null>(null)
  const [mode, setMode] = useState<ImportMode>('merge')
  const [issues, setIssues] = useState<ParseIssue[]>([])
  const [input, setInput] = useState<ImportInput | null>(null)
  const [summary, setSummary] = useState<BackupSummary | null>(null)
  const [wrapper, setWrapper] = useState<ExportWrapper | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [replaceError, setReplaceError] = useState<string | null>(null)
  const busy = backupState.isLoading || restoreState.isLoading

  function clear(): void {
    setInput(null)
    setSummary(null)
    setReviewing(false)
    setWrapper(null)
  }

  function apply(content: string, name: string | null): void {
    setText(content)
    setFileName(name)
    setDone(null)
    setReplaceError(null)
    setReviewing(false)
    const parsed = parseBackupFile(content)
    if (!parsed.ok) {
      clear()
      setWrapper(null)
      setIssues(parsed.issues)
      return
    }
    setIssues([])
    setWrapper(parsed.value.wrapper)
    setInput(parsed.value.input)
    setSummary(parsed.value.summary)
  }

  async function readFile(file: File | undefined): Promise<void> {
    if (!file) return
    apply(await file.text(), file.name)
  }

  async function replaceEverything(): Promise<void> {
    setReplaceError(null)
    const counts: BackupSummary = { ...EMPTY_SUMMARY }
    try {
      if (wrapper) {
        const result = await restore({ backup: wrapper }).unwrap()
        counts.words = result.added
        counts.categories = result.categories
        counts.sections = result.sections
      } else {
        const parsed = wortschatzExportSchema.safeParse(readJson(text))
        if (!parsed.success) return
        const result = await importBackup({ backup: parsed.data, mode: 'replace' }).unwrap()
        counts.words = result.words
        counts.categories = result.categories
        counts.sections = result.sections
      }
      setConfirming(false)
      setDone(
        `Replaced your library with ${counts.words} ${counts.words === 1 ? 'word' : 'words'}, ` +
          `${counts.categories} ${counts.categories === 1 ? 'category' : 'categories'} and ` +
          `${counts.sections} ${counts.sections === 1 ? 'section' : 'sections'}.`,
      )
      setText('')
      setFileName(null)
      clear()
      setIssues([])
    } catch (err) {
      setReplaceError(messageFor(err, 'That backup could not be restored.'))
    }
  }

  return (
    <div className="space-y-3">
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        aria-label="Backup file"
        onChange={(event) => void readFile(event.target.files?.[0])}
      />
      <div
        className="rounded-control border border-dashed border-border bg-surface-2 p-4 text-center"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault()
          void readFile(event.dataTransfer.files?.[0])
        }}
      >
        <button
          type="button"
          className="btn btn-outline w-full"
          onClick={() => fileInput.current?.click()}
        >
          <FileArrowUp size={18} weight="bold" />
          Choose a backup file
        </button>
        <p className="muted-label mt-2">or drop it here, or paste it below</p>
      </div>
      {fileName && <p className="muted-label">{fileName}</p>}

      <TextArea
        label="Paste the backup"
        value={text}
        rows={6}
        placeholder='{"format":"wortschatz-export", ...}'
        onChange={(value) => apply(value, null)}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-md">How to apply it</span>
        <SegmentedControl
          name="import-mode"
          label="How to apply the backup"
          options={[
            { value: 'merge', label: 'Merge' },
            { value: 'replace', label: 'Replace' },
          ]}
          value={mode}
          onChange={setMode}
        />
      </div>
      <p className="text-base text-muted">
        {mode === 'merge'
          ? 'Keeps everything you have. The file is shown next to your library so you can decide word by word.'
          : 'Deletes every word, section and category first, then restores the file exactly.'}
      </p>

      <ErrorList issues={issues} />

      {summary && !reviewing && (
        <BackupSummaryCard
          summary={summary}
          fileName={fileName}
          mode={mode}
          busy={busy}
          error={replaceError}
          onMerge={() => setReviewing(true)}
          onReplace={() => setConfirming(true)}
        />
      )}

      {reviewing && input && (
        <div className="space-y-3">
          <button
            type="button"
            className="btn btn-ghost w-full"
            onClick={() => setReviewing(false)}
          >
            Back to the file
          </button>
          <ReviewScreen
            input={input}
            onImported={() => {
              setText('')
              setFileName(null)
              setSummary(null)
              setIssues([])
            }}
            onReset={() => {
              setReviewing(false)
              setText('')
              setFileName(null)
              setSummary(null)
              setIssues([])
              setInput(null)
            }}
          />
        </div>
      )}

      {done && (
        <p role="status" className="text-md text-success">
          {done}
        </p>
      )}

      <TypeToConfirmDialog
        open={confirming}
        title="Replace your whole library?"
        description="Everything you have now is deleted first, then this file is restored exactly. This cannot be undone."
        word="REPLACE"
        confirmLabel="Replace everything"
        busy={busy}
        onOpenChange={setConfirming}
        onConfirm={() => void replaceEverything()}
      />
    </div>
  )
}
