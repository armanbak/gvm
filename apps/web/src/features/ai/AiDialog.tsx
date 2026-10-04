import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Sparkle } from '@phosphor-icons/react'
import {
  aiWordToWord,
  findMissingWords,
  GEMINI_MODELS,
  MAX_WORDS_PER_AI_BATCH,
  normalizeGermanLemma,
  type AiWord,
  type Word,
  type WordType,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { SelectField, TextArea, TextField } from '../../components/ui/FormField'
import { detailsFor, messageFor, type AiFailureDetails } from '../account/apiError'
import { useCreateWordMutation, useGenerateWordsMutation } from '../api/apiSlice'
import { AiResults } from './AiResults'
import { AiDialogHeader, type AiDialogTask } from './AiDialogHeader'

export interface AiDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** `save` writes every result into the library; `fill` hands one back to the editor. */
  mode: 'save' | 'fill'
  initial?: string
  initialType?: WordType
  onFill?: (word: Word) => void
  /** Called once every result has been written, so the list can start over. */
  onSaved?: () => void
  /** Which model call to run; only `generate` reads `text` as a word list. */
  task?: AiDialogTask
  /** The sentence the selection came from, so the answer has context. */
  context?: string
  /** Where a saved entry should land; empty keeps it in the library only. */
  sectionIds?: string[]
  /** Human name of `sectionIds[0]`, shown so the save destination is explicit. */
  sectionName?: string
  /** Overrides the default save button wording. */
  saveLabel?: string
}

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({ value: model.id, label: model.label }))

function splitWords(value: string): string[] {
  return value
    .split(/[\n,;]+/)
    .map((word) => word.trim())
    .filter(Boolean)
}

/** Long lists go out in small batches: one big request almost always comes back broken. */
function chunkWords(words: string[]): string[][] {
  const out: string[][] = []
  for (let i = 0; i < words.length; i += MAX_WORDS_PER_AI_BATCH) {
    out.push(words.slice(i, i + MAX_WORDS_PER_AI_BATCH))
  }
  return out
}

/**
 * Appends fetched words without duplicating ones already shown. Generating
 * again (e.g. for the words that did not come back) must never wipe what is
 * already there — closing and reopening the dialog starts over instead.
 */
function mergeAiWords(prev: AiWord[], next: AiWord[]): AiWord[] {
  const seen = new Set(prev.map((word) => normalizeGermanLemma(word.lemma)))
  const fresh = next.filter((word) => {
    const key = normalizeGermanLemma(word.lemma)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return [...prev, ...fresh]
}

/** The one AI surface: type words, review what came back, then act on it. */
export function AiDialog({
  open,
  onOpenChange,
  mode,
  initial,
  initialType,
  onFill,
  onSaved,
  task,
  context,
  sectionIds = [],
  sectionName,
  saveLabel,
}: AiDialogProps) {
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const [generate, generateState] = useGenerateWordsMutation()
  const [createWord, createState] = useCreateWordMutation()

  const [text, setText] = useState(initial ?? '')
  const [model, setModel] = useState(defaultModel)
  const [results, setResults] = useState<AiWord[]>([])
  const [selected, setSelected] = useState(0)
  const [error, setError] = useState<AiFailureDetails | null>(null)
  const [copied, setCopied] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [failed, setFailed] = useState<string[]>([])
  // Sync guard so two rapid clicks produce one request even before isLoading flips.
  const inFlightRef = useRef(false)
  const requestIdRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!open) return
    setText(initial ?? '')
    setModel(defaultModel)
    setResults([])
    setSelected(0)
    setError(null)
    setProgress(null)
    setFailed([])
  }, [open, initial, defaultModel])

  // Abort a running request on unmount only. The request itself is started from
  // the click handler below, never from an effect, so StrictMode never fires it twice.
  useEffect(() => () => abortRef.current?.abort(), [])

  const isSave = mode === 'save'
  const which = task ?? (isSave ? 'generate' : 'regenerate')
  const busy = generateState.isLoading || createState.isLoading || progress !== null

  /**
   * One batch at a time so a failure only loses its own ten words, never the
   * whole list. Returns what came back, the words that did not, and the first
   * request error so a total failure can still show the server's message.
   */
  async function fetchBatches(
    queue: string[],
    controller: AbortController,
  ): Promise<{ found: AiWord[]; missed: string[]; firstError: unknown }> {
    const batches = chunkWords(queue)
    const found: AiWord[] = []
    const missed: string[] = []
    let firstError: unknown = null
    // Random start slot per run: consecutive batches still get separate keys,
    // but small runs spread across all keys over time instead of always
    // hitting the first one. Explicit per click — never a silent retry.
    const keyOffset = Math.floor(Math.random() * 4096)
    if (batches.length > 1) setProgress({ done: 0, total: batches.length })
    for (const [index, batch] of batches.entries()) {
      if (controller.signal.aborted) break
      try {
        const answer = await generate({
          task: 'generate',
          model,
          words: batch,
          batchIndex: index,
          batchCount: batches.length,
          keyOffset,
        }).unwrap()
        if (controller.signal.aborted) break
        found.push(...answer.words)
        missed.push(
          ...findMissingWords(
            batch,
            answer.words.map((word) => word.lemma),
          ),
        )
      } catch (err) {
        missed.push(...batch)
        firstError ??= err
      }
      if (batches.length > 1) setProgress({ done: index + 1, total: batches.length })
    }
    setProgress(null)
    return { found, missed, firstError }
  }

  async function run(): Promise<void> {
    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId
    console.warn(`[ai-dialog] request ${requestId} click task=${which} model=${model}`)
    // Ignore repeat clicks while a request is running; the button is also disabled.
    if (inFlightRef.current) {
      console.warn(`[ai-dialog] request ${requestId} ignored duplicate (already in flight)`)
      return
    }
    const words = which === 'generate' ? splitWords(text) : []
    const lemma = text.trim()
    if ((which === 'generate' && words.length === 0) || (which !== 'generate' && !lemma)) return
    inFlightRef.current = true
    const controller = new AbortController()
    abortRef.current = controller
    try {
      if (which === 'generate') {
        const { found, missed, firstError } = await fetchBatches(words, controller)
        if (controller.signal.aborted) return
        // Merge, never replace: a second Generate keeps the earlier words.
        setResults((prev) => mergeAiWords(prev, found))
        setSelected(0)
        setFailed(missed)
        setError(
          found.length === 0
            ? firstError
              ? detailsFor(firstError, 'Something went wrong while talking to Gemini.')
              : { message: 'Nothing came back for that. Check the spelling and try again.' }
            : null,
        )
        console.warn(`[ai-dialog] request ${requestId} done words=${found.length}`)
        return
      }
      const answer = await generate({
        task: which,
        model,
        words: undefined,
        lemma: which === 'meaning_for_selection' ? undefined : lemma,
        type: which === 'meaning_for_selection' ? undefined : initialType,
        selection: which === 'meaning_for_selection' ? lemma : undefined,
        context: which === 'meaning_for_selection' ? context : undefined,
      }).unwrap()
      if (controller.signal.aborted) return
      setResults(answer.words)
      setSelected(0)
      setFailed([])
      setError(
        answer.words.length === 0
          ? { message: 'Nothing came back for that. Check the spelling and try again.' }
          : null,
      )
      console.warn(`[ai-dialog] request ${requestId} done words=${answer.words.length}`)
    } catch (err) {
      if (controller.signal.aborted) return
      setResults([])
      setError(detailsFor(err, 'Something went wrong while talking to Gemini.'))
      console.warn(`[ai-dialog] request ${requestId} failed`)
    } finally {
      inFlightRef.current = false
      if (abortRef.current === controller) abortRef.current = null
    }
  }

  async function retryFailed(): Promise<void> {
    if (inFlightRef.current || failed.length === 0) return
    inFlightRef.current = true
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const { found, missed } = await fetchBatches(failed, controller)
      if (controller.signal.aborted) return
      setResults((prev) => mergeAiWords(prev, found))
      setFailed(missed)
      if (found.length > 0) setError(null)
    } finally {
      inFlightRef.current = false
      if (abortRef.current === controller) abortRef.current = null
    }
  }

  async function save(): Promise<void> {
    try {
      for (const answer of results) {
        await createWord({ word: aiWordToWord(answer), sectionIds }).unwrap()
      }
      onSaved?.()
      onOpenChange(false)
    } catch (err) {
      setError({ message: messageFor(err, 'That word could not be saved.') })
    }
  }

  function technicalText(info: AiFailureDetails): string {
    return [
      `httpStatus: ${info.httpStatus ?? '-'}`,
      `geminiStatus: ${info.geminiStatus ?? '-'}`,
      `message: ${info.detail ?? info.message}`,
      info.retryAfterSeconds !== undefined
        ? `retryAfterSeconds: ${info.retryAfterSeconds}`
        : null,
    ]
      .filter(Boolean)
      .join('\n')
  }

  async function copyTechnical(info: AiFailureDetails): Promise<void> {
    try {
      await navigator.clipboard.writeText(`${info.message}\n${technicalText(info)}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  function fill(): void {
    const answer = results[selected]
    if (!answer || !onFill) return
    try {
      onFill(aiWordToWord(answer))
    } catch {
      setError({ message: 'That entry could not be used. Try generating it again.' })
      return
    }
    onOpenChange(false)
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(640px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-card border border-border bg-surface p-5 shadow-card focus:outline-none">
          <AiDialogHeader task={which} onClose={() => onOpenChange(false)} />

          <div className="mt-4 space-y-3">
            {which === 'generate' ? (
              <TextArea
                label="German words or phrases"
                value={text}
                rows={4}
                maxLength={2000}
                placeholder={'Bahnhof\nübermorgen, sich beeilen'}
                onChange={setText}
              />
            ) : which === 'meaning_for_selection' ? (
              <TextField
                label="Selected text"
                value={text}
                maxLength={600}
                placeholder="The text you highlighted"
                onChange={setText}
              />
            ) : (
              <TextField
                label="Word"
                value={text}
                maxLength={120}
                placeholder={initial ?? ''}
                onChange={setText}
              />
            )}
            <SelectField label="Model" value={model} options={MODEL_OPTIONS} onChange={setModel} />
          </div>

          <button
            type="button"
            className="btn btn-primary mt-4 w-full"
            disabled={busy || text.trim().length === 0}
            onClick={() => void run()}
          >
            <Sparkle size={18} weight="bold" />
            {generateState.isLoading || progress !== null ? 'Thinking…' : 'Generate'}
          </button>

          {progress && (
            <p className="mt-3 text-base text-muted" role="status">
              Batch {Math.min(progress.done + 1, progress.total)} of {progress.total}…
            </p>
          )}

          {failed.length > 0 && progress === null && (
            <div className="mt-3 rounded-control border border-border bg-surface-2 p-3">
              <p className="text-base">
                {failed.length} {failed.length === 1 ? 'word' : 'words'} did not come back.
              </p>
              <button
                type="button"
                className="btn btn-soft mt-2 w-full"
                disabled={busy}
                onClick={() => void retryFailed()}
              >
                Retry failed words
              </button>
            </div>
          )}

          {error && (
            <div role="alert" className="field-error mt-3">
              <p>{error.message}</p>
              {(error.httpStatus !== undefined ||
                error.geminiStatus !== undefined ||
                error.detail !== undefined) && (
                <details className="mt-2">
                  <summary className="cursor-pointer underline">Technical details</summary>
                  <dl className="mt-1 space-y-1 text-sm">
                    <div>
                      <dt className="inline font-semibold">httpStatus: </dt>
                      <dd className="inline">{error.httpStatus ?? '-'}</dd>
                    </div>
                    <div>
                      <dt className="inline font-semibold">geminiStatus: </dt>
                      <dd className="inline">{error.geminiStatus ?? '-'}</dd>
                    </div>
                    <div>
                      <dt className="inline font-semibold">Google&apos;s message: </dt>
                      <dd className="inline break-words">{error.detail ?? error.message}</dd>
                    </div>
                    {error.retryAfterSeconds !== undefined && (
                      <div>
                        <dt className="inline font-semibold">retryAfterSeconds: </dt>
                        <dd className="inline">{error.retryAfterSeconds}</dd>
                      </div>
                    )}
                  </dl>
                  <button
                    type="button"
                    className="btn btn-outline mt-2 px-3 py-1 text-sm"
                    onClick={() => void copyTechnical(error)}
                  >
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </details>
              )}
            </div>
          )}

          {results.length > 0 && (
            <AiResults
              words={results}
              selectable={mode === 'fill'}
              selected={selected}
              onSelect={setSelected}
            />
          )}

          {results.length > 0 && isSave && sectionIds.length > 0 && (
            <p className="muted-label mt-3">
              {sectionName ? (
                <>Words will also be filed into {sectionName}.</>
              ) : (
                <>Words will also be filed into the current section.</>
              )}
            </p>
          )}

          <div className="mt-5 flex gap-2">
            <button
              type="button"
              className="btn btn-outline flex-1"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </button>
            {results.length > 0 &&
              (isSave ? (
                <button
                  type="button"
                  className="btn btn-primary flex-1"
                  disabled={createState.isLoading}
                  onClick={() => void save()}
                >
                  {createState.isLoading
                    ? 'Saving…'
                    : (saveLabel ??
                      `Save ${results.length} word${results.length === 1 ? '' : 's'}`)}
                </button>
              ) : (
                <button type="button" className="btn btn-primary flex-1" onClick={fill}>
                  Use this entry
                </button>
              ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
