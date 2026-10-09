import { useEffect, useState } from 'react'
import { Flask, Sparkle } from '@phosphor-icons/react'
import {
  aiWordToWord,
  GEMINI_MODELS,
  type AiWord,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { EmptyState } from '../../components/ui/EmptyState'
import { SelectField } from '../../components/ui/FormField'
import { Spinner } from '../../components/ui/Spinner'
import { detailsFor, type AiFailureDetails } from '../account/apiError'
import { useCreateWordMutation, useGenerateWordsMutation } from '../api/apiSlice'
import { AdjDirectionToggle } from './AdjDirectionToggle'
import { LabResultCard } from './LabResultCard'
import {
  ADJ_DIRECTION_LABEL,
  cleanLemma,
  detectAdjDirection,
  taskForAdjDirection,
  type AdjDirection,
  type AdjMode,
  type LabHistoryEntry,
} from './labUtils'

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({ value: model.id, label: model.label }))

const TRY_THESE = ['lesen', 'Wolke', 'schön', 'Vorsicht']

type Status = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

interface AdjTabProps {
  /** A history source to refill the input with (consumed once). */
  replaySource: string | null
  onReplayConsumed: () => void
  onSaved: (entry: LabHistoryEntry) => void
}

/**
 * Adjective derivations: verbs and nouns become adjectives (lesen → lesbar),
 * adjectives become their verbs and nouns (schön → verschönern, Schönheit).
 * Auto mode reads the capitalisation: nouns are Capitalised, infinitives are
 * verbs, anything else is treated as the adjective itself.
 */
export function AdjTab({ replaySource, onReplayConsumed, onSaved }: AdjTabProps) {
  const showPersian = useAppSelector((state) => state.settings.showPersian)
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const [generate] = useGenerateWordsMutation()
  const [createWord] = useCreateWordMutation()

  const [input, setInput] = useState('')
  const [mode, setMode] = useState<AdjMode>('auto')
  const [model, setModel] = useState(defaultModel)
  const [status, setStatus] = useState<Status>('idle')
  const [results, setResults] = useState<AiWord[]>([])
  const [resolved, setResolved] = useState<{ source: string; direction: AdjDirection } | null>(null)
  const [error, setError] = useState<AiFailureDetails | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (replaySource === null) return
    setInput(replaySource)
    setResults([])
    setResolved(null)
    setStatus('idle')
    setSaved(false)
    setError(null)
    setNotice(null)
    onReplayConsumed()
  }, [replaySource, onReplayConsumed])

  const busy = status === 'loading'

  async function derive(lemmaOverride?: string): Promise<void> {
    const raw = lemmaOverride ?? input
    const lemma = cleanLemma(raw)
    if (!lemma) {
      setFieldError('Type a German word first.')
      return
    }
    setFieldError(null)
    setError(null)
    setNotice(null)
    setSaved(false)
    const direction = detectAdjDirection(lemma, mode)
    setResolved({ source: lemma, direction })
    setStatus('loading')
    setResults([])
    try {
      const answer = await generate({
        task: taskForAdjDirection(direction),
        model,
        lemma,
      }).unwrap()
      if (answer.words.length === 0) {
        setStatus('empty')
      } else {
        setResults(answer.words)
        setStatus('ready')
      }
    } catch (err) {
      setStatus('error')
      setError(detailsFor(err, 'Something went wrong while talking to Gemini.'))
    }
  }

  async function save(): Promise<void> {
    if (results.length === 0 || !resolved) return
    setSaving(true)
    try {
      for (const answer of results) {
        await createWord({ word: aiWordToWord(answer), sectionIds: [] }).unwrap()
      }
      setSaved(true)
      const first = results[0]!
      onSaved({
        id: `${Date.now()}-${first.lemma}`,
        kind: 'adjective',
        source: resolved.source,
        direction: resolved.direction,
        resultLemma: first.lemma,
        resultType: first.type,
        at: new Date().toISOString(),
      })
      setNotice(`Saved ${results.length} ${results.length === 1 ? 'word' : 'words'} to your library.`)
    } catch {
      setError({ message: 'That word could not be saved. Please try again.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <form
        className="card space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          void derive()
        }}
      >
        <div>
          <label className="muted-label mb-1.5 block" htmlFor="adj-input">
            German word
          </label>
          <input
            id="adj-input"
            className={`field ${fieldError ? 'field-error' : ''}`}
            value={input}
            maxLength={120}
            placeholder="lesen, Wolke, schön …"
            autoComplete="off"
            aria-invalid={fieldError ? true : undefined}
            onChange={(event) => {
              setInput(event.target.value)
              if (fieldError) setFieldError(null)
            }}
          />
          {fieldError && (
            <p className="mt-1 text-base text-danger" role="alert">
              {fieldError}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AdjDirectionToggle value={mode} onChange={setMode} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label="Model" value={model} options={MODEL_OPTIONS} onChange={setModel} />
          <div className="flex items-end">
            <button type="submit" className="btn btn-primary w-full" disabled={busy || input.trim().length === 0}>
              <Sparkle size={18} weight="bold" />
              {busy ? 'Deriving…' : 'Derive'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="muted-label">Try:</span>
          {TRY_THESE.map((sample) => (
            <button
              key={sample}
              type="button"
              className="chip border border-border bg-surface-2 hover:border-muted"
              onClick={() => {
                setInput(sample)
                void derive(sample)
              }}
            >
              {sample}
            </button>
          ))}
        </div>
      </form>

      {resolved && (
        <div className="mt-4">
          <p className="muted-label mt-2 text-center">
            {ADJ_DIRECTION_LABEL[resolved.direction]}
            {mode === 'auto' ? ' · auto-detected' : ''}
          </p>
        </div>
      )}

      <div className="mt-4">
        {status === 'idle' && !resolved && (
          <EmptyState icon={Flask} title="Nothing brewing yet">
            Type a word above and press Derive. Verbs and nouns become adjectives —
            adjectives become their verbs and nouns.
          </EmptyState>
        )}

        {busy && !resolved && (
          <div className="flex justify-center py-16" role="status" aria-label="Deriving">
            <Spinner size={28} />
          </div>
        )}

        {status === 'ready' && results.length > 0 && (
          <LabResultCard
            words={results}
            showPersian={showPersian}
            saving={saving}
            saved={saved}
            onSave={() => void save()}
          />
        )}

        {status === 'empty' && resolved && (
          <div className="card text-center">
            <p className="text-lg font-bold">No common derivation found</p>
            <p className="mt-1 text-base text-muted">
              Gemini could not find a everyday{' '}
              {resolved.direction === 'to-adjective' ? 'adjective' : 'verb or noun'} for
              “{resolved.source}”. Check the spelling or try another word.
            </p>
          </div>
        )}

        {status === 'error' && error && (
          <div role="alert" className="field-error card">
            <p>{error.message}</p>
          </div>
        )}

        {notice && (
          <p role="status" className="mt-3 text-center text-base text-success-strong">
            {notice}
          </p>
        )}
      </div>
    </>
  )
}
