import { useState } from 'react'
import { parseImportInput, type ImportInput, type ParseIssue } from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { TextArea } from '../../components/ui/FormField'
import { CopyPromptButton } from './CopyPromptButton'
import { ErrorList } from './ErrorList'
import { ReviewScreen } from './ReviewScreen'
import { TargetSectionSelect, useTargetSection } from './TargetSectionSelect'

/**
 * Paste whatever JSON a model produced. Both export shapes and the bare
 * `{"words": [...]}` answer are accepted, code fences and all.
 */
export function AiJsonPanel() {
  const [text, setText] = useState('')
  const [input, setInput] = useState<ImportInput | null>(null)
  const [issues, setIssues] = useState<ParseIssue[]>([])
  const flexibleFields = useAppSelector((state) => state.settings.flexibleFields)
  const { targetSectionId, setTargetSectionId, target } = useTargetSection()
  // Every successful check replaces the review list (remount via key) so a
  // re-checked paste never merges stale rows from the previous one.
  const [runId, setRunId] = useState(0)

  function preview(): void {
    const result = parseImportInput(text, { flexible: flexibleFields })
    setIssues(result.issues)
    setInput(result.ok ? (result.data ?? null) : null)
    if (result.ok && result.data) setRunId((id) => id + 1)
  }

  function reset(): void {
    setText('')
    setInput(null)
    setIssues([])
  }

  const skippedWords = new Set(
    issues.map((issue) => issue.word).filter((word) => word !== undefined),
  ).size

  return (
    <div className="space-y-3">
      <TextArea
        label="Paste the AI answer"
        value={text}
        rows={8}
        placeholder={'{"words": [...]}'}
        onChange={setText}
      />
      <button
        type="button"
        className="btn btn-outline w-full"
        disabled={text.trim().length === 0}
        onClick={preview}
      >
        Check it
      </button>
      <p className="text-sm text-muted">
        Long lists break most models — about 10 words per paste works best, and words with
        problems are skipped instead of rejecting everything.
      </p>

      <div className="rounded-control border border-border bg-surface-2 p-3">
        <p className="muted-label">No model yet?</p>
        <div className="mt-2">
          <CopyPromptButton />
        </div>
      </div>

      <ErrorList issues={issues} />

      <TargetSectionSelect value={targetSectionId} onChange={setTargetSectionId} />

      {input && (
        <>
          <p className="muted-label">
            {input.entries.length} {input.entries.length === 1 ? 'word' : 'words'} recognised
            {skippedWords > 0
              ? ` · ${skippedWords} skipped below`
              : ''}
            .
          </p>
          <ReviewScreen key={runId} input={input} target={target} onImported={() => setText('')} onReset={reset} />
        </>
      )}
    </div>
  )
}
