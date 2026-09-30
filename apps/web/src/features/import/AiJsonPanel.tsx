import { useState } from 'react'
import { parseImportInput, type ImportInput, type ParseIssue } from '@wortschatz/shared'
import { TextArea } from '../../components/ui/FormField'
import { ErrorList } from './ErrorList'
import { ImportPreview } from './ImportPreview'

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

      <ErrorList issues={issues} />

      {input && (
        <>
          <p className="muted-label">
            {input.entries.length} {input.entries.length === 1 ? 'word' : 'words'} recognised.
          </p>
          <ImportPreview input={input} onImported={() => setText('')} onReset={reset} />
        </>
      )}
    </div>
  )
}
