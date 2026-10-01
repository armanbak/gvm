import { useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Sparkle, X } from '@phosphor-icons/react'
import {
  aiWordToWord,
  GEMINI_MODELS,
  type AiRequest,
  type AiWord,
  type Word,
  type WordType,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { SelectField, TextArea, TextField } from '../../components/ui/FormField'
import { messageFor } from '../account/apiError'
import { useCreateWordMutation, useGenerateWordsMutation } from '../api/apiSlice'
import { AiResults } from './AiResults'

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
  task?: Extract<
    AiRequest['task'],
    'generate' | 'regenerate' | 'derive_noun_from_verb' | 'derive_verb_from_noun'
  >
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
}: AiDialogProps) {
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const [generate, generateState] = useGenerateWordsMutation()
  const [createWord, createState] = useCreateWordMutation()

  const [text, setText] = useState(initial ?? '')
  const [model, setModel] = useState(defaultModel)
  const [results, setResults] = useState<AiWord[]>([])
  const [selected, setSelected] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setText(initial ?? '')
    setModel(defaultModel)
    setResults([])
    setSelected(0)
    setError(null)
  }, [open, initial, defaultModel])

  const isSave = mode === 'save'
  const which = task ?? (isSave ? 'generate' : 'regenerate')
  const busy = generateState.isLoading || createState.isLoading

  async function run(): Promise<void> {
    const words = which === 'generate' ? splitWords(text) : []
    const lemma = text.trim()
    if ((which === 'generate' && words.length === 0) || (which !== 'generate' && !lemma)) return
    try {
      const answer = await generate({
        task: which,
        model,
        words: which === 'generate' ? words : undefined,
        lemma: which === 'generate' ? undefined : lemma,
        type: which === 'generate' ? undefined : initialType,
      }).unwrap()
      setResults(answer.words)
      setSelected(0)
      setError(
        answer.words.length === 0
          ? 'Nothing came back for that. Check the spelling and try again.'
          : null,
      )
    } catch (err) {
      setResults([])
      setError(messageFor(err, 'Something went wrong while talking to Gemini.'))
    }
  }

  async function save(): Promise<void> {
    try {
      for (const answer of results) {
        await createWord({ word: aiWordToWord(answer), sectionIds: [] }).unwrap()
      }
      onSaved?.()
      onOpenChange(false)
    } catch (err) {
      setError(messageFor(err, 'That word could not be saved.'))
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
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-lg font-bold">
                {which === 'generate'
                  ? 'Add words with AI'
                  : which === 'regenerate'
                    ? 'Generate with AI'
                    : 'Derive with AI'}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-base text-muted">
                {which === 'generate'
                  ? 'List the German words you want to learn. Gemini writes the Persian meanings and examples.'
                  : which === 'regenerate'
                    ? 'Gemini rewrites this entry and keeps its type.'
                    : 'Gemini writes the entry that belongs to this one, in the matching type.'}
              </Dialog.Description>
            </div>
            <button
              type="button"
              className="icon-btn h-9 w-9 shrink-0"
              aria-label="Close"
              onClick={() => onOpenChange(false)}
            >
              <X size={18} />
            </button>
          </div>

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
            <p role="alert" className="field-error mt-3">
              {error}
            </p>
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
                    : `Save ${results.length} word${results.length === 1 ? '' : 's'}`}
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
