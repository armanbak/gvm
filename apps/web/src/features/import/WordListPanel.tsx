import { useState } from 'react'
import { ArrowsClockwise } from '@phosphor-icons/react'
import {
  GEMINI_MODELS,
  entriesFromAiWords,
  parseWordList,
  type ExportEntry,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { SelectField, TextArea } from '../../components/ui/FormField'
import { useGenerateWordsMutation } from '../api/apiSlice'
import { CopyPromptButton } from './CopyPromptButton'
import { ReviewScreen } from './ReviewScreen'

/** One model call is capped here so a long list cannot time out the Worker. */
const BATCH_SIZE = 10
const MAX_WORDS = 200

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({ value: model.id, label: model.label }))

function chunk(words: string[]): string[][] {
  const out: string[][] = []
  for (let i = 0; i < words.length; i += BATCH_SIZE) out.push(words.slice(i, i + BATCH_SIZE))
  return out
}

/** How many words were typed, duplicates included, so the difference can be shown. */
function countTyped(text: string): number {
  return text
    .split(/[\n,;]+/)
    .map((word) => word.trim())
    .filter(Boolean).length
}

/** A plain list of German words, filled in ten at a time by Gemini. */
export function WordListPanel() {
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const [generate, generateState] = useGenerateWordsMutation()
  const [model, setModel] = useState(defaultModel)
  const [text, setText] = useState('')
  const [entries, setEntries] = useState<ExportEntry[] | null>(null)
  const [failed, setFailed] = useState<string[]>([])
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const words = parseWordList(text)
  const duplicates = Math.max(0, countTyped(text) - words.length)
  const overLimit = words.length > MAX_WORDS

  async function runInBatches(
    queue: string[],
  ): Promise<{ entries: ExportEntry[]; missed: string[] }> {
    const batches = chunk(queue)
    const collected: ExportEntry[] = []
    const missed: string[] = []
    setProgress({ done: 0, total: batches.length })
    for (const [index, batch] of batches.entries()) {
      setProgress({ done: index, total: batches.length })
      try {
        const answer = await generate({ task: 'generate', model, words: batch }).unwrap()
        collected.push(...entriesFromAiWords(answer.words))
        const seen = new Set(answer.words.map((word) => word.lemma.toLowerCase()))
        missed.push(...batch.filter((word) => !seen.has(word.toLowerCase())))
      } catch {
        missed.push(...batch)
      }
      setProgress({ done: index + 1, total: batches.length })
    }
    setProgress(null)
    return { entries: collected, missed }
  }

  async function run(queue: string[]): Promise<void> {
    if (queue.length === 0) return
    setError(null)
    setEntries(null)
    const result = await runInBatches(queue)
    setEntries(result.entries)
    setFailed(result.missed)
    if (result.entries.length === 0) {
      setError('Nothing came back for that list. Check the spelling and try again.')
    }
  }

  function reset(): void {
    setText('')
    setEntries(null)
    setFailed([])
    setError(null)
  }

  const busy = progress !== null || generateState.isLoading

  return (
    <div className="space-y-3">
      <TextArea
        label="German words"
        value={text}
        rows={6}
        placeholder={'Bahnhof\nübermorgen, sich beeilen'}
        onChange={setText}
      />
      <p className="muted-label">
        {words.length === 0
          ? 'One word per line, or separated by commas.'
          : overLimit
            ? `That is ${words.length} words — the most in one go is ${MAX_WORDS}.`
            : `${words.length} ${words.length === 1 ? 'word' : 'words'} to look up` +
              (duplicates > 0
                ? `, ${duplicates} ${duplicates === 1 ? 'duplicate' : 'duplicates'} removed`
                : '')}
      </p>

      <SelectField label="Model" value={model} options={MODEL_OPTIONS} onChange={setModel} />

      <div className="rounded-control border border-border bg-surface-2 p-3">
        <p className="muted-label">Prefer another model?</p>
        <div className="mt-2">
          <CopyPromptButton />
        </div>
      </div>

      <button
        type="button"
        className="btn btn-outline w-full"
        disabled={words.length === 0 || overLimit || busy}
        onClick={() => void run(words)}
      >
        {busy ? 'Thinking…' : 'Fill them in with AI'}
      </button>

      {progress && (
        <p className="text-base text-muted" role="status">
          Batch {Math.min(progress.done + 1, progress.total)} of {progress.total}…
        </p>
      )}

      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}

      {failed.length > 0 && !busy && (
        <div className="rounded-control border border-border bg-surface-2 p-3">
          <p className="text-base">
            {failed.length} {failed.length === 1 ? 'word' : 'words'} did not come back.
          </p>
          <button
            type="button"
            className="btn btn-soft mt-2 w-full"
            onClick={() => void run(failed)}
          >
            <ArrowsClockwise size={16} />
            Retry failed words
          </button>
        </div>
      )}

      {entries && entries.length > 0 && (
        <ReviewScreen
          input={{ entries, placements: {} }}
          onImported={() => setText('')}
          onReset={reset}
        />
      )}
    </div>
  )
}
