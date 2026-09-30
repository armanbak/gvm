import { useState } from 'react'
import { parseAiResult, type AiWord, type ParseIssue } from '@wortschatz/shared'
import { TextArea } from '../../components/ui/FormField'
import { ImportPreview } from './ImportPreview'

/** Paste the JSON any model produced; it is validated before anything is saved. */
export function AiJsonPanel() {
  const [text, setText] = useState('')
  const [words, setWords] = useState<AiWord[] | null>(null)
  const [issues, setIssues] = useState<ParseIssue[]>([])

  function preview(): void {
    const result = parseAiResult(text)
    if (!result.ok || !result.data) {
      setWords(null)
      setIssues(result.issues)
      return
    }
    setIssues([])
    setWords(result.data.words)
  }

  function reset(): void {
    setText('')
    setWords(null)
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

      {issues.length > 0 && (
        <ul
          className="rounded-control border border-danger bg-danger-soft p-3 text-base"
          role="alert"
        >
          {issues.map((issue, index) => (
            <li key={index}>
              {issue.line ? `Line ${issue.line}: ` : ''}
              {issue.path}: {issue.message}
            </li>
          ))}
        </ul>
      )}

      {words && (
        <ImportPreview
          words={words}
          onImported={() => {
            setText('')
            setIssues([])
          }}
          onReset={reset}
        />
      )}
    </div>
  )
}
