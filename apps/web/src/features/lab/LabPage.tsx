import { useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowCounterClockwise, ClockCounterClockwise, Flask, Sparkle, Trash } from '@phosphor-icons/react'
import {
  aiWordToWord,
  GEMINI_MODELS,
  type AiWord,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { SelectField } from '../../components/ui/FormField'
import { Spinner } from '../../components/ui/Spinner'
import { detailsFor, type AiFailureDetails } from '../account/apiError'
import { useCreateWordMutation, useGenerateWordsMutation } from '../api/apiSlice'
import { DirectionToggle } from './DirectionToggle'
import { FaDeTab } from './FaDeTab'
import { LabResultCard } from './LabResultCard'
import { TransformStage } from './TransformStage'
import {
  cleanLemma,
  clearLabHistory,
  detectDirection,
  DIRECTION_LABEL,
  loadLabHistory,
  recordLabHistory,
  taskForDirection,
  type LabDirection,
  type LabHistoryEntry,
  type LabMode,
} from './labUtils'

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({ value: model.id, label: model.label }))

const TRY_THESE = ['laufen', 'Antwort', 'schön', 'Besprechung']

type Status = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

type LabTab = 'morph' | 'fade'

const TABS: { value: LabTab; label: string }[] = [
  { value: 'morph', label: 'Verb ⇄ Noun' },
  { value: 'fade', label: 'Fa → De' },
]

/**
 * Word Lab: type a German word, watch it morph into its verb or noun form.
 * Both directions run through the existing Gemini derive tasks, so any word
 * works — verbs nominalise, nouns and adjectives verbalise.
 */
export default function LabPage() {
  const showPersian = useAppSelector((state) => state.settings.showPersian)
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const [generate] = useGenerateWordsMutation()
  const [createWord] = useCreateWordMutation()

  const [input, setInput] = useState('')
  const [mode, setMode] = useState<LabMode>('auto')
  const [model, setModel] = useState(defaultModel)
  const [status, setStatus] = useState<Status>('idle')
  const [results, setResults] = useState<AiWord[]>([])
  const [resolved, setResolved] = useState<{ source: string; direction: LabDirection } | null>(null)
  const [error, setError] = useState<AiFailureDetails | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [history, setHistory] = useState<LabHistoryEntry[]>(() => loadLabHistory())
  const [tab, setTab] = useState<LabTab>('morph')
  const [fadeReplay, setFadeReplay] = useState<string | null>(null)

  const busy = status === 'loading'

  async function transform(lemmaOverride?: string): Promise<void> {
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
    const direction = detectDirection(lemma, mode)
    setResolved({ source: lemma, direction })
    setStatus('loading')
    setResults([])
    try {
      const answer = await generate({
        task: taskForDirection(direction),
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
      setHistory(
        recordLabHistory({
          id: `${Date.now()}-${first.lemma}`,
          kind: 'morph',
          source: resolved.source,
          direction: resolved.direction,
          resultLemma: first.lemma,
          resultType: first.type,
          at: new Date().toISOString(),
        }),
      )
      setNotice(`Saved ${results.length} ${results.length === 1 ? 'word' : 'words'} to your library.`)
    } catch {
      setError({ message: 'That word could not be saved. Please try again.' })
    } finally {
      setSaving(false)
    }
  }

  function reverse(): void {
    const target = results[0]?.lemma
    if (!target || !resolved) return
    setMode(resolved.direction === 'verb-to-noun' ? 'noun-to-verb' : 'verb-to-noun')
    setInput(target)
    setResults([])
    setResolved(null)
    setStatus('idle')
    setSaved(false)
    setNotice(null)
  }

  function replay(entry: LabHistoryEntry): void {
    if (entry.kind === 'fade') {
      setTab('fade')
      setFadeReplay(entry.source)
      return
    }
    setTab('morph')
    setMode(entry.direction)
    setInput(entry.source)
    setResults([])
    setResolved(null)
    setStatus('idle')
    setSaved(false)
    setError(null)
    setNotice(null)
  }

  return (
    <>
      <PageHeader
        title="Word Lab"
        description="Morph German words between verbs and nouns — or start from Persian and find the best German translation."
      />

      <div role="tablist" aria-label="Lab mode" className="mb-4 inline-flex rounded-control border border-border bg-surface-2 p-1">
        {TABS.map((option) => {
          const active = option.value === tab
          return (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(option.value)}
              className={[
                'relative rounded-control px-4 py-2 text-sm font-semibold transition-colors',
                active ? 'text-accent-strong' : 'text-muted hover:text-text',
              ].join(' ')}
            >
              {active && (
                <motion.span
                  layoutId="lab-tab-pill"
                  className="absolute inset-0 rounded-control bg-accent-soft"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                />
              )}
              <span className="relative">{option.label}</span>
            </button>
          )
        })}
      </div>

      {tab === 'morph' ? (
        <>
      <form
        className="card space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          void transform()
        }}
      >
        <div>
          <label className="muted-label mb-1.5 block" htmlFor="lab-input">
            German word
          </label>
          <input
            id="lab-input"
            className={`field ${fieldError ? 'field-error' : ''}`}
            value={input}
            maxLength={120}
            placeholder="laufen, Antwort, schön …"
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
          <DirectionToggle value={mode} onChange={setMode} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label="Model" value={model} options={MODEL_OPTIONS} onChange={setModel} />
          <div className="flex items-end">
            <button type="submit" className="btn btn-primary w-full" disabled={busy || input.trim().length === 0}>
              <Sparkle size={18} weight="bold" />
              {busy ? 'Transforming…' : 'Transform'}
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
                void transform(sample)
              }}
            >
              {sample}
            </button>
          ))}
        </div>
      </form>

      {resolved && (
        <div className="mt-4">
          <TransformStage
            source={resolved.source}
            target={status === 'ready' ? (results[0]?.lemma ?? null) : null}
            direction={resolved.direction}
            loading={busy}
          />
          <p className="muted-label mt-2 text-center">
            {DIRECTION_LABEL[resolved.direction]}
            {mode === 'auto' ? ' · auto-detected' : ''}
          </p>
        </div>
      )}

      <div className="mt-4">
        {status === 'idle' && !resolved && (
          <EmptyState icon={Flask} title="Nothing brewing yet">
            Type a word above and press Transform. Adjectives work too — schön becomes
            verschönern.
          </EmptyState>
        )}

        {busy && !resolved && (
          <div className="flex justify-center py-16" role="status" aria-label="Transforming">
            <Spinner size={28} />
          </div>
        )}

        {status === 'ready' && results.length > 0 && (
          <>
            <LabResultCard
              words={results}
              showPersian={showPersian}
              saving={saving}
              saved={saved}
              onSave={() => void save()}
            />
            <button type="button" className="btn btn-outline mt-3 w-full" onClick={reverse}>
              <ArrowCounterClockwise size={18} />
              Reverse it back
            </button>
          </>
        )}

        {status === 'empty' && resolved && (
          <div className="card text-center">
            <p className="text-lg font-bold">No common derivation found</p>
            <p className="mt-1 text-base text-muted">
              Gemini could not find a everyday {resolved.direction === 'verb-to-noun' ? 'noun' : 'verb'} for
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
      ) : (
        <FaDeTab
          replaySource={fadeReplay}
          onReplayConsumed={() => setFadeReplay(null)}
          onSaved={(entry) => setHistory(recordLabHistory(entry))}
        />
      )}

      {history.length > 0 && (
        <section aria-label="Recent transforms" className="card mt-4">
          <div className="flex items-center justify-between gap-2">
            <p className="muted-label flex items-center gap-2">
              <ClockCounterClockwise size={16} />
              Recent transforms
            </p>
            <button
              type="button"
              className="icon-btn h-9 w-9"
              aria-label="Clear history"
              onClick={() => {
                clearLabHistory()
                setHistory([])
              }}
            >
              <Trash size={16} />
            </button>
          </div>
          <ul className="mt-2 space-y-1.5">
            {history.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  className="flex w-full flex-wrap items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm hover:bg-surface-2"
                  onClick={() => replay(entry)}
                >
                  <span className="font-semibold">{entry.source}</span>
                  <span className="text-muted">→</span>
                  <span className="font-semibold text-accent-strong">{entry.resultLemma}</span>
                  <span className="chip border border-border text-xs">{entry.kind === 'fade' ? 'Fa → De' : DIRECTION_LABEL[entry.direction]}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
