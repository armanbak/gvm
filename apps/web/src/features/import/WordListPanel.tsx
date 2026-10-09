import { useState } from 'react'
import { ArrowsClockwise } from '@phosphor-icons/react'
import {
  GEMINI_MODELS,
  entriesFromAiWords,
  entryKey,
  parseWordList,
  type ExportEntry,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { SelectField, TextArea } from '../../components/ui/FormField'
import { useGenerateWordsMutation } from '../api/apiSlice'
import { messageFor } from '../account/apiError'
import { BatchProblems } from '../ai/BatchProblems'
import { AiLoadingSkeleton } from '../ai/AiLoadingSkeleton'
import { invalidRetryWords, runBatches, type BatchFailure, type InvalidReport } from '../ai/batchFetch'
import { CopyPromptButton } from './CopyPromptButton'
import { ReviewScreen } from './ReviewScreen'
import { TargetSectionSelect, useTargetSection } from './TargetSectionSelect'

/** One model call is capped so a long list cannot time out the Worker. */
const MAX_WORDS = 200

/** Words per request, from Settings → AI (1-10). Fewer words, fewer cut-offs. */
function clampBatchSize(value: unknown): number {
  const size = typeof value === 'number' ? Math.round(value) : Number.NaN
  if (!Number.isFinite(size)) return 5
  return Math.min(10, Math.max(1, size))
}

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({ value: model.id, label: model.label }))

/** How many words were typed, duplicates included, so the difference can be shown. */
function countTyped(text: string): number {
  return text
    .split(/[\n,;]+/)
    .map((word) => word.trim())
    .filter(Boolean).length
}

/** A plain list of German words, filled in small batches by Gemini. */
export function WordListPanel() {
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const batchSizeSetting = clampBatchSize(useAppSelector((state) => state.settings.aiBatchSize))
  const [generate, generateState] = useGenerateWordsMutation()
  const [model, setModel] = useState(defaultModel)
  const { targetSectionId, setTargetSectionId, target } = useTargetSection()
  const [text, setText] = useState('')
  const [entries, setEntries] = useState<ExportEntry[] | null>(null)
  const [failed, setFailed] = useState<string[]>([])
  const [failures, setFailures] = useState<BatchFailure[]>([])
  const [invalid, setInvalid] = useState<InvalidReport[]>([])
  const [notices, setNotices] = useState<string[]>([])
  const [progress, setProgress] = useState<{
    done: number
    total: number
    wait: number | null
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Fresh lookups replace the review list (remount via key); an explicit retry
  // appends into the same review so fetched words are never wiped.
  const [runId, setRunId] = useState(0)

  const words = parseWordList(text)
  const duplicates = Math.max(0, countTyped(text) - words.length)
  const overLimit = words.length > MAX_WORDS

  async function runInBatches(queue: string[], batchSize: number = batchSizeSetting) {
    const outcome = await runBatches({
      queue,
      batchSize,
      model,
      send: (request) => generate(request).unwrap(),
      onProgress: (done, total, waitSeconds) => setProgress({ done, total, wait: waitSeconds }),
    })
    setProgress(null)
    return {
      entries: entriesFromAiWords(outcome.found),
      missed: outcome.missed,
      failures: outcome.failures,
      invalid: outcome.invalid,
      notices: outcome.notices,
      firstError: outcome.failures[0]?.error ?? null,
    }
  }

  async function run(queue: string[], opts?: { append?: boolean; batchSize?: number }): Promise<void> {
    if (queue.length === 0) return
    const append = opts?.append === true
    setError(null)
    // A fresh lookup replaces; an explicit retry appends so fetched words are
    // never wiped. Nothing refetches on its own — retry only runs on click.
    if (!append) {
      setEntries(null)
      setFailed([])
      setRunId((id) => id + 1)
    }
    const result = await runInBatches(queue, opts?.batchSize ?? batchSizeSetting)
    setFailures(result.failures)
    setInvalid(result.invalid)
    setNotices(result.notices)
    setEntries((prev) => {
      if (!append) return result.entries
      const seen = new Set((prev ?? []).map((entry) => entryKey(entry)))
      const fresh = result.entries.filter((entry) => {
        const key = entryKey(entry)
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      return [...(prev ?? []), ...fresh]
    })
    setFailed(result.missed)
    if (result.entries.length === 0) {
      // Total failure: say exactly what the server said instead of a generic
      // line. Partial misses keep the per-word box below; nothing is retried
      // silently — the user decides whether to press retry.
      setError(
        result.firstError
          ? messageFor(result.firstError, 'Nothing came back for that list. Check the spelling and try again.')
          : 'Nothing came back for that list. Check the spelling and try again.',
      )
    } else if (result.missed.length > 0 && result.firstError) {
      setError(messageFor(result.firstError, 'Some words did not come back.'))
    }
  }

  function reset(): void {
    setText('')
    setEntries(null)
    setFailed([])
    setFailures([])
    setInvalid([])
    setNotices([])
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

      <TargetSectionSelect value={targetSectionId} onChange={setTargetSectionId} />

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
        <AiLoadingSkeleton done={progress.done} total={progress.total} waitSeconds={progress.wait} />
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
            onClick={() => void run(failed, { append: true })}
          >
            <ArrowsClockwise size={16} />
            Retry failed words
          </button>
        </div>
      )}

      {invalid.length > 0 && !busy && (
        <div className="rounded-control border border-border bg-surface-2 p-3">
          <p className="text-base">
            {invalid.length} {invalid.length === 1 ? 'entry' : 'entries'} failed validation.
          </p>
          <p className="mt-1 text-sm text-muted">
            Tricky words do better alone — each is resent on its own.
          </p>
          <button
            type="button"
            className="btn btn-soft mt-2 w-full"
            onClick={() => void run(invalidRetryWords(invalid), { append: true, batchSize: 1 })}
          >
            <ArrowsClockwise size={16} />
            Retry invalid one by one
          </button>
        </div>
      )}

      {!busy && <BatchProblems failures={failures} invalid={invalid} notices={notices} />}

      {entries && entries.length > 0 && (
        <ReviewScreen
          key={runId}
          input={{ entries, placements: {} }}
          target={target}
          onImported={() => setText('')}
          onReset={reset}
        />
      )}
    </div>
  )
}
