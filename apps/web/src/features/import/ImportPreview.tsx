import { useState } from 'react'
import { CheckCircle, WarningCircle } from '@phosphor-icons/react'
import { entryKey, type ImportInput } from '@wortschatz/shared'
import { messageFor } from '../account/apiError'
import { useImportCommitMutation } from '../api/apiSlice'
import { AiResults } from '../ai/AiResults'

interface ImportPreviewProps {
  input: { entries: ImportInput['entries']; placements: ImportInput['placements'] }
  /** Called once the batch has been written, so the panel can drop its raw input. */
  onImported: () => void
  /** Called when the reader wants to start over, so the panel can drop everything. */
  onReset: () => void
}

/** What was parsed, and the single button that writes it into the library. */
export function ImportPreview({ input, onImported, onReset }: ImportPreviewProps) {
  const [commit, commitState] = useImportCommitMutation()
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(0)

  const entries = input.entries

  async function save(): Promise<void> {
    setError(null)
    try {
      const result = await commit({
        items: entries.map((entry) => ({
          entry,
          choice: 'add' as const,
          placements: input.placements[entryKey(entry)],
        })),
      }).unwrap()
      setSaved(result.added)
      onImported()
    } catch (err) {
      setError(messageFor(err, 'Those words could not be saved.'))
    }
  }

  if (saved > 0) {
    return (
      <div className="card" role="status">
        <p className="flex items-center gap-2 text-md font-semibold text-success">
          <CheckCircle size={18} />
          {saved} {saved === 1 ? 'word' : 'words'} added to your library.
        </p>
        <button
          type="button"
          className="btn btn-outline mt-3 w-full"
          onClick={() => {
            setSaved(0)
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
        {entries.length} {entries.length === 1 ? 'entry' : 'entries'} ready to import
      </p>
      <AiResults words={entries} selectable={false} selected={0} onSelect={() => undefined} />

      {error && (
        <p role="alert" className="field-error mt-3 flex items-center gap-2">
          <WarningCircle size={16} />
          {error}
        </p>
      )}

      <button
        type="button"
        className="btn btn-primary mt-4 w-full"
        disabled={commitState.isLoading}
        onClick={() => void save()}
      >
        {commitState.isLoading
          ? 'Importing…'
          : `Import ${entries.length} ${entries.length === 1 ? 'word' : 'words'}`}
      </button>
    </div>
  )
}
