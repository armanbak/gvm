import { useRef, useState } from 'react'
import { FileArrowUp, WarningCircle } from '@phosphor-icons/react'
import {
  parseBackup,
  type ImportMode,
  type ParseIssue,
  type WortschatzExport,
} from '@wortschatz/shared'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { TextArea } from '../../components/ui/FormField'
import { messageFor } from '../account/apiError'
import { useImportBackupMutation } from '../api/apiSlice'

/** Restore a `wortschatz-export/v1` file, either merging or replacing. */
export function BackupPanel() {
  const [importBackup, importState] = useImportBackupMutation()
  const fileInput = useRef<HTMLInputElement>(null)

  const [text, setText] = useState('')
  const [fileName, setFileName] = useState<string | null>(null)
  const [mode, setMode] = useState<ImportMode>('merge')
  const [issues, setIssues] = useState<ParseIssue[]>([])
  const [backup, setBackup] = useState<WortschatzExport | null>(null)
  const [summary, setSummary] = useState<string | null>(null)

  async function readFile(file: File | undefined): Promise<void> {
    if (!file) return
    const content = await file.text()
    setFileName(file.name)
    apply(content)
  }

  function apply(content: string): void {
    setText(content)
    setSummary(null)
    const result = parseBackup(content)
    if (!result.ok || !result.data) {
      setBackup(null)
      setIssues(result.issues)
      return
    }
    setIssues([])
    setBackup(result.data)
  }

  async function restore(): Promise<void> {
    if (!backup) return
    setSummary(null)
    try {
      const counts = await importBackup({ backup, mode }).unwrap()
      setSummary(
        `Restored ${counts.words} ${counts.words === 1 ? 'word' : 'words'}, ` +
          `${counts.categories} ${counts.categories === 1 ? 'category' : 'categories'} and ` +
          `${counts.sections} ${counts.sections === 1 ? 'section' : 'sections'}` +
          (counts.skipped ? ` — ${counts.skipped} already existed.` : '.'),
      )
      setBackup(null)
      setText('')
      setFileName(null)
    } catch (err) {
      setIssues([
        { path: 'backup', message: messageFor(err, 'That backup could not be restored.') },
      ])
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
      <button
        type="button"
        className="btn btn-outline w-full"
        onClick={() => fileInput.current?.click()}
      >
        <FileArrowUp size={18} weight="bold" />
        Choose a backup file
      </button>
      {fileName && <p className="muted-label">{fileName}</p>}

      <TextArea
        label="Paste the backup"
        value={text}
        rows={6}
        placeholder='{"version":"wortschatz-export/v1", ...}'
        onChange={(value) => apply(value)}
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
          ? 'Keeps everything you have and adds what is missing. Words you already own are skipped.'
          : 'Deletes every word, section and category first, then restores the file exactly.'}
      </p>

      {issues.length > 0 && (
        <ul
          className="rounded-control border border-danger bg-danger-soft p-3 text-base"
          role="alert"
        >
          {issues.map((issue, index) => (
            <li key={index}>
              {issue.path}: {issue.message}
            </li>
          ))}
        </ul>
      )}

      {backup && (
        <div className="card">
          <p className="text-md font-semibold">
            {backup.words.length} {backup.words.length === 1 ? 'word' : 'words'} ·{' '}
            {backup.categories.length} {backup.categories.length === 1 ? 'category' : 'categories'}{' '}
            · {backup.sections.length} {backup.sections.length === 1 ? 'section' : 'sections'}
          </p>
          <p className="muted-label mt-1">Exported {backup.exportedAt ?? 'at an unknown time'}</p>
          <button
            type="button"
            className={`btn ${mode === 'replace' ? 'btn-danger' : 'btn-primary'} mt-3 w-full`}
            disabled={importState.isLoading}
            onClick={() => void restore()}
          >
            {importState.isLoading
              ? 'Restoring…'
              : mode === 'replace'
                ? 'Replace my library'
                : 'Merge into my library'}
          </button>
        </div>
      )}

      {summary && (
        <p role="status" className="card flex items-start gap-2 text-md text-success">
          <WarningCircle size={16} className="mt-0.5 shrink-0" />
          {summary}
        </p>
      )}
    </div>
  )
}
