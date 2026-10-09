import { useEffect, useState } from 'react'
import { GraduationCap, Sparkle } from '@phosphor-icons/react'
import {
  GEMINI_MODELS,
  MAX_GRAMMAR_TOPIC_CHARS,
  type AiGrammarInvalid,
  type AiGrammarResponse,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { EmptyState } from '../../components/ui/EmptyState'
import { SelectField } from '../../components/ui/FormField'
import { detailsFor, type AiFailureDetails } from '../account/apiError'
import { useExplainGrammarMutation, useSaveGrammarMutation } from '../api/apiSlice'
import { GrammarResult } from './GrammarResult'
import { cleanGrammarTopic } from './grammarUtils'

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({ value: model.id, label: model.label }))

const TRY_THESE = ['Passiv im Präsens', 'Konjunktiv II', 'Wechselpräpositionen', 'Relativsätze']

type Status = 'idle' | 'loading' | 'ready' | 'error'

interface GrammarTabProps {
  /** A saved topic to refill the input with (consumed once). */
  replayTopic?: string | null
  onReplayConsumed?: () => void
}

/**
 * The grammar tutor: name a German grammar topic and get a full explanation
 * in simple German — the tutor judges the level itself — with examples,
 * comparisons with easily confused grammars, pitfalls, and an interactive
 * test. The whole answer (quiz included) can be saved to the Saved tab.
 */
export function GrammarTab({ replayTopic, onReplayConsumed }: GrammarTabProps) {
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const [explain, explainState] = useExplainGrammarMutation()
  const [saveGrammar] = useSaveGrammarMutation()

  const [input, setInput] = useState('')
  const [model, setModel] = useState(defaultModel)
  const [status, setStatus] = useState<Status>('idle')
  const [topic, setTopic] = useState<string | null>(null)
  const [grammar, setGrammar] = useState<AiGrammarResponse | null>(null)
  const [invalid, setInvalid] = useState<AiGrammarInvalid[]>([])
  const [error, setError] = useState<AiFailureDetails | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!replayTopic) return
    setInput(replayTopic)
    setGrammar(null)
    setTopic(null)
    setStatus('idle')
    setSaved(false)
    setError(null)
    setNotice(null)
    onReplayConsumed?.()
  }, [replayTopic, onReplayConsumed])

  const busy = status === 'loading' || explainState.isLoading
  const canAsk = !busy && cleanGrammarTopic(input).length > 0

  async function ask(topicOverride?: string): Promise<void> {
    const cleaned = cleanGrammarTopic(topicOverride ?? input)
    if (!cleaned) {
      setFieldError('Schreib zuerst eine Grammatik auf — zum Beispiel „Passiv im Präsens“.')
      return
    }
    setFieldError(null)
    setError(null)
    setNotice(null)
    setSaved(false)
    setTopic(cleaned)
    setStatus('loading')
    setGrammar(null)
    try {
      const answer = await explain({
        grammar: cleaned,
        model,
      }).unwrap()
      setGrammar(answer.grammar)
      setInvalid(answer.invalid ?? [])
      setStatus('ready')
    } catch (err) {
      setStatus('error')
      setError(detailsFor(err, 'Der Tutor konnte nicht antworten. Versuch es noch einmal.'))
    }
  }

  async function save(): Promise<void> {
    if (!grammar || !topic || saving || saved) return
    setSaving(true)
    setNotice(null)
    try {
      await saveGrammar({
        topic,
        level: grammar.level,
        explanation: grammar,
      }).unwrap()
      setSaved(true)
    } catch {
      setNotice('Das konnte nicht gespeichert werden. Versuch es noch einmal.')
    } finally {
      setSaving(false)
    }
  }

  function reset(): void {
    setInput('')
    setTopic(null)
    setGrammar(null)
    setInvalid([])
    setError(null)
    setSaved(false)
    setNotice(null)
    setStatus('idle')
  }

  return (
    <>
      {status !== 'ready' && (
        <form
          className="card space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void ask()
          }}
        >
          <div>
            <label className="muted-label mb-1.5 block" htmlFor="grammar-input">
              Grammatik
            </label>
            <input
              id="grammar-input"
              className={`field ${fieldError ? 'field-error' : ''}`}
              value={input}
              maxLength={MAX_GRAMMAR_TOPIC_CHARS}
              placeholder="Passiv im Präsens, Konjunktiv II …"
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

          <SelectField label="Model" value={model} options={MODEL_OPTIONS} onChange={setModel} />

          <button type="submit" className="btn btn-primary w-full" disabled={!canAsk}>
            <Sparkle size={18} weight="bold" />
            {status === 'loading' ? 'Der Tutor erklärt…' : 'Erklären lassen'}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <span className="muted-label">Try:</span>
            {TRY_THESE.map((sample) => (
              <button
                key={sample}
                type="button"
                className="chip border border-border bg-surface-2 hover:border-muted"
                onClick={() => {
                  setInput(sample)
                  void ask(sample)
                }}
              >
                {sample}
              </button>
            ))}
          </div>
        </form>
      )}

      <div className="mt-4">
        {status === 'idle' && (
          <EmptyState icon={GraduationCap} title="Noch keine Erklärung">
            Schreib oben eine Grammatik auf — zum Beispiel „Konjunktiv II“ — und der Tutor
            erklärt sie dir auf einfachem Deutsch, mit Beispielen, Vergleichen und einem Test.
          </EmptyState>
        )}

        {status === 'loading' && (
          <div className="space-y-2" role="status" aria-label="Erklärung wird geladen">
            {[0, 1].map((skeleton) => (
              <div key={skeleton} className="card space-y-2" aria-hidden="true">
                <div className="h-5 w-2/5 animate-pulse rounded-control bg-surface-2" />
                <div className="h-4 w-full animate-pulse rounded-control bg-surface-2" />
                <div className="h-4 w-3/4 animate-pulse rounded-control bg-surface-2" />
              </div>
            ))}
          </div>
        )}

        {status === 'error' && error && (
          <div role="alert" className="field-error card">
            <p>{error.message}</p>
            <button type="button" className="btn btn-outline mt-3 w-full" onClick={() => void ask()}>
              Try again
            </button>
          </div>
        )}

        {status === 'ready' && grammar && topic && (
          <>
            <GrammarResult
              grammar={grammar}
              invalid={invalid}
              topic={topic}
              saving={saving}
              saved={saved}
              onSave={() => void save()}
              onReset={reset}
            />
            {notice && (
              <p role="alert" className="field-error mt-3">
                {notice}
              </p>
            )}
          </>
        )}
      </div>
    </>
  )
}
