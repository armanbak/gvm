import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { CheckCircle, Sparkle, Translate } from '@phosphor-icons/react'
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
import { AiResults } from '../ai/AiResults'
import type { LabHistoryEntry } from './labUtils'

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({ value: model.id, label: model.label }))

const TRY_THESE = ['دوست داشتن', 'زیبا', 'سفر', 'غذا خوردن']

type Status = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

interface FaDeTabProps {
  /** A history source to refill the input with (consumed once). */
  replaySource: string | null
  onReplayConsumed: () => void
  onSaved: (entry: LabHistoryEntry) => void
}

/**
 * Persian → German: type a Persian word, pick the best German translation
 * from ranked candidates, then save the chosen entry to the library.
 */
export function FaDeTab({ replaySource, onReplayConsumed, onSaved }: FaDeTabProps) {
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const [generate] = useGenerateWordsMutation()
  const [createWord] = useCreateWordMutation()
  const reduceMotion = useReducedMotion()

  const [input, setInput] = useState('')
  const [model, setModel] = useState(defaultModel)
  const [status, setStatus] = useState<Status>('idle')
  const [source, setSource] = useState<string | null>(null)
  const [results, setResults] = useState<AiWord[]>([])
  const [selected, setSelected] = useState(0)
  const [error, setError] = useState<AiFailureDetails | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (replaySource === null) return
    setInput(replaySource)
    setResults([])
    setSource(null)
    setStatus('idle')
    setSaved(false)
    setError(null)
    setNotice(null)
    onReplayConsumed()
  }, [replaySource, onReplayConsumed])

  const busy = status === 'loading'

  async function translate(persianOverride?: string): Promise<void> {
    const persian = (persianOverride ?? input).trim().slice(0, 120)
    if (!persian) {
      setFieldError('Type a Persian word first.')
      return
    }
    setFieldError(null)
    setError(null)
    setNotice(null)
    setSaved(false)
    setSource(persian)
    setStatus('loading')
    setResults([])
    setSelected(0)
    try {
      const answer = await generate({
        task: 'translate_from_persian',
        model,
        persian,
      }).unwrap()
      if (answer.words.length === 0) {
        setStatus('empty')
      } else {
        setResults(answer.words)
        setSelected(0)
        setStatus('ready')
      }
    } catch (err) {
      setStatus('error')
      setError(detailsFor(err, 'Something went wrong while talking to Gemini.'))
    }
  }

  async function save(): Promise<void> {
    const chosen = results[selected]
    if (!chosen || !source) return
    setSaving(true)
    try {
      await createWord({ word: aiWordToWord(chosen), sectionIds: [] }).unwrap()
      setSaved(true)
      onSaved({
        id: `${Date.now()}-${chosen.lemma}`,
        kind: 'fade',
        source,
        direction: 'noun-to-verb',
        resultLemma: chosen.lemma,
        resultType: chosen.type,
        at: new Date().toISOString(),
      })
      setNotice(`Saved ${chosen.lemma} to your library.`)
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
          void translate()
        }}
      >
        <div>
          <label className="muted-label mb-1.5 block" htmlFor="fade-input">
            Persian word
          </label>
          <input
            id="fade-input"
            dir="rtl"
            lang="fa"
            className={`field fa text-right ${fieldError ? 'field-error' : ''}`}
            value={input}
            maxLength={120}
            placeholder="دوست داشتن …"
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

        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label="Model" value={model} options={MODEL_OPTIONS} onChange={setModel} />
          <div className="flex items-end">
            <button type="submit" className="btn btn-primary w-full" disabled={busy || input.trim().length === 0}>
              <Sparkle size={18} weight="bold" />
              {busy ? 'Translating…' : 'Translate'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="muted-label">Try:</span>
          {TRY_THESE.map((sample) => (
            <button
              key={sample}
              type="button"
              lang="fa"
              className="chip border border-border bg-surface-2 hover:border-muted"
              onClick={() => {
                setInput(sample)
                void translate(sample)
              }}
            >
              {sample}
            </button>
          ))}
        </div>
      </form>

      <div className="mt-4">
        {status === 'idle' && (
          <EmptyState icon={Translate} title="Nothing translated yet">
            Type a Persian word above — Gemini suggests the best German translations,
            ordered by usefulness.
          </EmptyState>
        )}

        {busy && (
          <div className="flex justify-center py-16" role="status" aria-label="Translating">
            <Spinner size={28} />
          </div>
        )}

        {status === 'ready' && results.length > 0 && (
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reduceMotion ? { duration: 0 } : { duration: 0.25, ease: 'easeOut' }}
          >
            <p className="muted-label mb-2">
              {results.length} {results.length === 1 ? 'candidate' : 'candidates'} for “{source}” — pick
              one, then save it.
            </p>
            <AiResults words={results} selectable selected={selected} onSelect={setSelected} />
            <button
              type="button"
              className="btn btn-primary mt-3 w-full"
              disabled={saving || saved}
              onClick={() => void save()}
            >
              {saved ? (
                <>
                  <CheckCircle size={18} weight="fill" />
                  Saved to your library
                </>
              ) : (
                <> {saving ? 'Saving…' : `Save ${results[selected]?.lemma ?? 'word'} to library`}
                </>
              )}
            </button>
          </motion.div>
        )}

        {status === 'empty' && (
          <div className="card text-center">
            <p className="text-lg font-bold">No common translation found</p>
            <p className="mt-1 text-base text-muted">
              Gemini could not find an everyday German translation for “{source}”. Check the
              spelling or try another word.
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
