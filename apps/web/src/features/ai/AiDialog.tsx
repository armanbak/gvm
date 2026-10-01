import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Sparkle } from '@phosphor-icons/react'
import {
  aiWordToWord,
  GEMINI_MODELS,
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
  }, [open, initial, defaultModel])

  // Abort a running request on unmount only. The request itself is started from
  // the click handler below, never from an effect, so StrictMode never fires it twice.
  useEffect(() => () => abortRef.current?.abort(), [])

  const isSave = mode === 'save'
  const which = task ?? (isSave ? 'generate' : 'regenerate')
  const busy = generateState.isLoading || createState.isLoading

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
      const answer = await generate({
        task: which,
        model,
        words: which === 'generate' ? words : undefined,
        lemma: which === 'generate' || which === 'meaning_for_selection' ? undefined : lemma,
        type: which === 'generate' || which === 'meaning_for_selection' ? undefined : initialType,
        selection: which === 'meaning_for_selection' ? lemma : undefined,
        context: which === 'meaning_for_selection' ? context : undefined,
      }).unwrap()
      if (controller.signal.aborted) return
      setResults(answer.words)
      setSelected(0)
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
    onFill(aiWordToWord(answer))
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
            {generateState.isLoading ? 'Thinking…' : 'Generate'}
          </button>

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
