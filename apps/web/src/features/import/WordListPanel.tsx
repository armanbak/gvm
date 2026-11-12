import { useMemo, useState } from 'react'
import { ArrowsClockwise, Camera, X } from '@phosphor-icons/react'
import {
  EXTRACT_MARKING_LABELS,
  EXTRACT_MARKINGS,
  GEMINI_MODELS,
  entriesFromAiWords,
  entryKey,
  normalizeExtractedWord,
  normalizeGermanLemma,
  parseWordList,
  type AiExtractItem,
  type ExportEntry,
  type ExtractMarking,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { SelectField, TextArea } from '../../components/ui/FormField'
import { Spinner } from '../../components/ui/Spinner'
import { useExtractWordsMutation, useGenerateWordsMutation } from '../api/apiSlice'
import { messageFor } from '../account/apiError'
import { BatchProblems } from '../ai/BatchProblems'
import { AiLoadingSkeleton } from '../ai/AiLoadingSkeleton'
import {
  invalidRetryWords,
  runBatches,
  type BatchFailure,
  type InvalidReport,
} from '../ai/batchFetch'
import { downscaleImage, type ImageProblem } from '../review/imageDownscale'
import { TextDropzone } from '../review/TextDropzone'
import { CopyPromptButton } from './CopyPromptButton'
import { ReviewScreen } from './ReviewScreen'
import { TargetSectionSelect, useTargetSection } from './TargetSectionSelect'

/** One model call is capped so a long list cannot time out the Worker. */
const MAX_WORDS = 200

/** Words per request, from Settings → AI (1-10). Fewer words, fewer cut-offs. */
function clampBatchSize(value: unknown): number {
  const size = typeof value === 'number' ? Math.round(value) : Number.NaN
  if (!Number.isFinite(size)) return 5
  return Math.min(5, Math.max(1, size))
}

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({ value: model.id, label: model.label }))
const MARKING_OPTIONS = EXTRACT_MARKINGS.map((value) => ({
  value,
  label: EXTRACT_MARKING_LABELS[value],
}))

function photoProblem(problem: ImageProblem): string {
  if (problem === 'type') return 'That file is not a photo. Choose a JPG, PNG, WebP or HEIC image.'
  if (problem === 'size') return 'That photo is larger than 8 MB. Choose a smaller one.'
  return 'The photo could not be read. Try taking it again.'
}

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
  const [extract, extractState] = useExtractWordsMutation()
  const [model, setModel] = useState(defaultModel)
  const { targetSectionId, setTargetSectionId, target } = useTargetSection()
  const [text, setText] = useState('')
  // Photo entries live apart from the textarea: a highlighted sentence may
  // contain commas, which parseWordList would split into separate words.
  const [photoWords, setPhotoWords] = useState<AiExtractItem[]>([])
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [photo, setPhoto] = useState<string | null>(null)
  const [marking, setMarking] = useState<ExtractMarking>('all')
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [photoNotice, setPhotoNotice] = useState<string | null>(null)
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

  const typedWords = useMemo(() => parseWordList(text), [text])
  const words = useMemo(() => {
    const seen = new Set(typedWords.map((word) => normalizeGermanLemma(word)))
    const merged = [...typedWords]
    for (const item of photoWords) {
      const key = normalizeGermanLemma(item.word)
      if (!key || seen.has(key)) continue
      seen.add(key)
      merged.push(item.word)
    }
    return merged
  }, [typedWords, photoWords])
  const duplicates = Math.max(0, countTyped(text) - typedWords.length)
  const overLimit = words.length > MAX_WORDS

  /** Sentence lookup for a requested word, used to resolve split verbs. */
  function contextFor(word: string): string {
    const key = normalizeGermanLemma(word)
    const match = photoWords.find((item) => normalizeGermanLemma(item.word) === key)
    return match?.context?.trim() ?? ''
  }

  async function onPhotoFile(file: File | undefined): Promise<void> {
    if (!file) return
    setPhotoError(null)
    setPhotoNotice(null)
    try {
      const image = await downscaleImage(file)
      if (previewUrl) URL.revokeObjectURL(previewUrl)
      setPreviewUrl(image.previewUrl)
      setPhoto(image.data)
    } catch (problem) {
      setPhotoError(photoProblem(problem as ImageProblem))
    }
  }

  function clearPhoto(): void {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(null)
    setPhoto(null)
    setPhotoError(null)
    setPhotoNotice(null)
  }

  /**
   * Reads the marked words from a photo and appends them to the word list.
   * Extracted sentences stay attached to their words so the later AI run can
   * tell "aufgeben" from "geben" and "sich freuen auf" from "sich freuen über".
   */
  async function readPhoto(): Promise<void> {
    if (!photo || extractState.isLoading) return
    setPhotoError(null)
    setPhotoNotice(null)
    try {
      const answer = await extract({
        image: { mimeType: 'image/jpeg', data: photo },
        marking,
        model,
      }).unwrap()
      const existing = new Set(words.map((word) => normalizeGermanLemma(word)))
      const additions: AiExtractItem[] = []
      for (const raw of answer.extraction.words) {
        const item = normalizeExtractedWord(raw)
        const key = normalizeGermanLemma(item.word)
        if (existing.has(key)) continue
        if (additions.some((entry) => normalizeGermanLemma(entry.word) === key)) continue
        existing.add(key)
        additions.push(item)
      }
      if (additions.length === 0) {
        setPhotoNotice(
          answer.extraction.words.length === 0
            ? 'No marked words were found. Try another marking or a sharper photo.'
            : 'Those words are already in the list.',
        )
        return
      }
      setPhotoWords((previous) => [...previous, ...additions])
      setPhotoNotice(
        `Added ${additions.length} ${additions.length === 1 ? 'word' : 'words'} from the photo.`,
      )
    } catch (failure) {
      setPhotoError(
        messageFor(failure, 'The words could not be read. Try again or choose another marking.'),
      )
    }
  }

  function removePhotoWord(word: string): void {
    const key = normalizeGermanLemma(word)
    setPhotoWords((previous) => previous.filter((item) => normalizeGermanLemma(item.word) !== key))
  }

  async function runInBatches(queue: string[], batchSize: number = batchSizeSetting) {
    const hasContexts = queue.some((word) => contextFor(word).trim().length > 0)
    const outcome = await runBatches({
      queue,
      batchSize,
      model,
      send: (request) => generate(request).unwrap(),
      // Carry the photo sentence with each word so the model can resolve a
      // separable prefix or pick the right fixed preposition. Context-free
      // word lists keep the legacy request shape.
      makeRequest: hasContexts
        ? (batch, index, batchCount, keyOffset, requestModel) => ({
            task: 'generate',
            model: requestModel,
            words: batch,
            contexts: batch.map((word) => contextFor(word)),
            batchIndex: index,
            batchCount,
            keyOffset,
          })
        : undefined,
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

  async function run(
    queue: string[],
    opts?: { append?: boolean; batchSize?: number },
  ): Promise<void> {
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
          ? messageFor(
              result.firstError,
              'Nothing came back for that list. Check the spelling and try again.',
            )
          : 'Nothing came back for that list. Check the spelling and try again.',
      )
    } else if (result.missed.length > 0 && result.firstError) {
      setError(messageFor(result.firstError, 'Some words did not come back.'))
    }
  }

  function reset(): void {
    setText('')
    setPhotoWords([])
    clearPhoto()
    setEntries(null)
    setFailed([])
    setFailures([])
    setInvalid([])
    setNotices([])
    setError(null)
  }

  const busy = progress !== null || generateState.isLoading || extractState.isLoading

  return (
    <div className="space-y-3">
      <TextArea
        label="German words"
        value={text}
        rows={6}
        placeholder={'Bahnhof\nübermorgen, sich beeilen'}
        onChange={setText}
      />
      {photoWords.length > 0 && (
        <ul aria-label="Words from the photo" className="flex flex-wrap gap-1.5">
          {photoWords.map((item) => (
            <li
              key={normalizeGermanLemma(item.word)}
              className="flex max-w-full items-start gap-1 rounded-full border border-border bg-surface-2 py-1 pl-2.5 pr-1"
              title={item.context?.trim() || undefined}
            >
              <span className="min-w-0 truncate text-sm">{item.word}</span>
              <button
                type="button"
                className="icon-btn h-5 w-5 shrink-0 text-muted hover:text-danger"
                aria-label={`Remove ${item.word} from the word list`}
                onClick={() => removePhotoWord(item.word)}
              >
                <X size={12} weight="bold" />
              </button>
            </li>
          ))}
        </ul>
      )}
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

      <details className="rounded-control border border-border bg-surface-2 p-3">
        <summary className="cursor-pointer text-base font-semibold">
          Or read the words from a photo
        </summary>
        <div className="mt-3 space-y-3">
          <p className="text-sm text-muted">
            Photograph a marked German text. Only the words under your marks are added to the list
            above, together with their sentence.
          </p>
          <TextDropzone
            previewUrl={previewUrl}
            disabled={extractState.isLoading}
            onFile={(file) => void onPhotoFile(file)}
            onClear={clearPhoto}
          />
          <SelectField
            label="Which mark?"
            value={marking}
            options={MARKING_OPTIONS}
            onChange={(value) => setMarking(value as ExtractMarking)}
          />
          <button
            type="button"
            className="btn btn-outline w-full"
            disabled={!photo || extractState.isLoading}
            onClick={() => void readPhoto()}
          >
            {extractState.isLoading ? <Spinner size={16} /> : <Camera size={17} weight="bold" />}
            {extractState.isLoading ? 'Reading the photo…' : 'Read words from photo'}
          </button>
          {photoError && (
            <p role="alert" className="field-error">
              {photoError}
            </p>
          )}
          {photoNotice && (
            <p role="status" className="muted-label">
              {photoNotice}
            </p>
          )}
        </div>
      </details>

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
        <AiLoadingSkeleton
          done={progress.done}
          total={progress.total}
          waitSeconds={progress.wait}
        />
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
          onImported={() => {
            setText('')
            setPhotoWords([])
          }}
          onReset={reset}
        />
      )}
    </div>
  )
}
