import { useState } from 'react'
import { CheckCircle, WarningCircle } from '@phosphor-icons/react'
import { aiWordToWord, type AiWord } from '@wortschatz/shared'
import { messageFor } from '../account/apiError'
import { useCreateWordMutation } from '../api/apiSlice'
import { AiResults } from '../ai/AiResults'

interface ImportPreviewProps {
  words: AiWord[]
  /** Called once every word has been written, so the panel can drop its raw input. */
  onImported: () => void
  /** Called when the reader wants to start over, so the panel can drop everything. */
  onReset: () => void
}

/** What was parsed, and the single button that writes it into the library. */
export function ImportPreview({ words, onImported, onReset }: ImportPreviewProps) {
  const [createWord, createState] = useCreateWordMutation()
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  async function save(): Promise<void> {
    setError(null)
    try {
      for (const answer of words) {
        await createWord({ word: aiWordToWord(answer), sectionIds: [] }).unwrap()
      }
      setSaved(true)
      onImported()
    } catch (err) {
      setError(messageFor(err, 'Those words could not be saved.'))
    }
  }

  if (saved) {
    return (
      <div className="card" role="status">
        <p className="flex items-center gap-2 text-md font-semibold text-success">
          <CheckCircle size={18} />
          {words.length} {words.length === 1 ? 'word' : 'words'} added to your library.
        </p>
        <button
          type="button"
          className="btn btn-outline mt-3 w-full"
          onClick={() => {
            setSaved(false)
            onReset()
          }}
        >
          Import more
        </button>
      </div>
    )
  }

  return (
    <div>
      <p className="muted-label">
        {words.length} {words.length === 1 ? 'entry' : 'entries'} ready to import
      </p>
      <AiResults words={words} selectable={false} selected={0} onSelect={() => undefined} />

      {error && (
        <p role="alert" className="field-error mt-3 flex items-center gap-2">
          <WarningCircle size={16} />
          {error}
        </p>
      )}

      <button
        type="button"
        className="btn btn-primary mt-4 w-full"
        disabled={createState.isLoading}
        onClick={() => void save()}
      >
        {createState.isLoading
          ? 'Importing…'
          : `Import ${words.length} ${words.length === 1 ? 'word' : 'words'}`}
      </button>
    </div>
  )
}
