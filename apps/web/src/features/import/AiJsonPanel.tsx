import { useState } from 'react'
import { parseImportInput, type ImportInput, type ParseIssue } from '@wortschatz/shared'
import { TextArea } from '../../components/ui/FormField'
import { CopyPromptButton } from './CopyPromptButton'
import { ErrorList } from './ErrorList'
import { ReviewScreen } from './ReviewScreen'

/**
 * Paste whatever JSON a model produced. Both export shapes and the bare
 * `{"words": [...]}` answer are accepted, code fences and all.
 */
export function AiJsonPanel() {
  const [text, setText] = useState('')
  const [input, setInput] = useState<ImportInput | null>(null)
  const [issues, setIssues] = useState<ParseIssue[]>([])

  function preview(): void {
    const result = parseImportInput(text)
    if (!result.ok || !result.data) {
      setInput(null)
      setIssues(result.issues)
      return
    }
    setIssues([])
    setInput(result.data)
  }

  function reset(): void {
    setText('')
    setInput(null)
    setIssues([])
  }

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

      <div className="rounded-control border border-border bg-surface-2 p-3">
        <p className="muted-label">No model yet?</p>
        <div className="mt-2">
          <CopyPromptButton />
        </div>
      </div>

      <ErrorList issues={issues} />

      {input && (
        <>
          <p className="muted-label">
            {input.entries.length} {input.entries.length === 1 ? 'word' : 'words'} recognised.
          </p>
          <ReviewScreen input={input} onImported={() => setText('')} onReset={reset} />
        </>
      )}
    </div>
  )
}
