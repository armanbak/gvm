import { useState, type FormEvent } from 'react'
import { ArrowsLeftRight, Sparkle } from '@phosphor-icons/react'
import { GEMINI_MODELS, type AiCompareResponse } from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { EmptyState } from '../../components/ui/EmptyState'
import { SelectField } from '../../components/ui/FormField'
import { Spinner } from '../../components/ui/Spinner'
import { detailsFor, type AiFailureDetails } from '../account/apiError'
import { useCompareWordsMutation } from '../api/apiSlice'

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({ value: model.id, label: model.label }))
const SAMPLES = [
  ['sprechen', 'reden', 'sagen'],
  ['gehen', 'laufen', 'fahren'],
  ['kennen', 'wissen', 'können'],
]

/** Splits comma, semicolon or line separated input and drops exact repeats. */
export function parseCompareWords(value: string): string[] {
  const seen = new Set<string>()
  const words: string[] = []
  for (const raw of value.split(/[,;\n]+/)) {
    const word = raw.trim().replace(/\s+/g, ' ')
    if (!word) continue
    const key = word.toLocaleLowerCase('de')
    if (seen.has(key)) continue
    seen.add(key)
    words.push(word)
  }
  return words
}

type Status = 'idle' | 'loading' | 'ready' | 'error'

/**
 * Ask how a handful of German words differ. The answer names the shared idea,
 * then gives one concrete nuance and example per word plus the sharpest pairs.
 */
export function CompareTab() {
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const [compareWords] = useCompareWordsMutation()
  const [input, setInput] = useState('')
  const [model, setModel] = useState(defaultModel)
  const [status, setStatus] = useState<Status>('idle')
  const [answer, setAnswer] = useState<AiCompareResponse | null>(null)
  const [error, setError] = useState<AiFailureDetails | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)

  const words = parseCompareWords(input)
  const busy = status === 'loading'

  async function compare(event?: FormEvent): Promise<void> {
    event?.preventDefault()
    if (words.length < 2) {
      setFieldError('Type at least two German words.')
      return
    }
    if (words.length > 8) {
      setFieldError('Compare at most eight words at a time.')
      return
    }
    setFieldError(null)
    setError(null)
    setAnswer(null)
    setStatus('loading')
    try {
      const result = await compareWords({ words, model }).unwrap()
      setAnswer(result.comparison)
      setStatus('ready')
    } catch (err) {
      setError(detailsFor(err, 'Something went wrong while talking to Gemini.'))
      setStatus('error')
    }
  }

  function useSample(sample: string[]): void {
    setInput(sample.join(', '))
    setFieldError(null)
  }

  return (
    <div>
      <form className="card space-y-3" onSubmit={(event) => void compare(event)}>
        <div>
          <label className="muted-label mb-1.5 block" htmlFor="lab-compare-input">
            German words to compare
          </label>
          <textarea
            id="lab-compare-input"
            className={`field min-h-24 resize-y ${fieldError ? 'field-error' : ''}`}
            value={input}
            maxLength={1000}
            placeholder={'sprechen, reden, sagen\nOne per line or separated by commas'}
            aria-invalid={fieldError ? true : undefined}
            onChange={(event) => {
              setInput(event.target.value)
              if (fieldError) setFieldError(null)
            }}
          />
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            {fieldError ? (
              <p className="text-base text-danger" role="alert">
                {fieldError}
              </p>
            ) : (
              <p className="text-sm text-muted">
                {words.length === 0
                  ? 'Two to eight words.'
                  : `${words.length} word${words.length === 1 ? '' : 's'} ready.`}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="muted-label">Try:</span>
              {SAMPLES.map((sample) => (
                <button
                  key={sample.join('-')}
                  type="button"
                  className="chip border border-border bg-surface-2 text-xs hover:border-muted"
                  onClick={() => useSample(sample)}
                >
                  {sample.join(' / ')}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label="Model" value={model} options={MODEL_OPTIONS} onChange={setModel} />
          <div className="flex items-end">
            <button
              type="submit"
              className="btn btn-primary w-full"
              disabled={busy || words.length < 2}
            >
              <Sparkle size={18} weight="bold" />
              {busy ? 'Comparing…' : 'Compare words'}
            </button>
          </div>
        </div>
      </form>

      <div className="mt-4">
        {status === 'idle' && (
          <EmptyState icon={ArrowsLeftRight} title="Which word fits?">
            Enter two or more words that are easy to confuse. The AI explains the shared meaning,
            the nuance of each word and the sharpest differences.
          </EmptyState>
        )}

        {busy && (
          <div className="flex justify-center py-16" role="status" aria-label="Comparing words">
            <Spinner size={28} />
          </div>
        )}

        {status === 'error' && error && (
          <div role="alert" className="field-error card">
            <p>{error.message}</p>
          </div>
        )}

        {status === 'ready' && answer && (
          <section aria-label="Word comparison" className="space-y-3">
            <div className="card">
              <p className="muted-label">The short answer</p>
              <p className="mt-1 whitespace-pre-line text-base leading-relaxed" dir="auto">
                {answer.summary}
              </p>
            </div>

            <ul className="grid gap-3 md:grid-cols-2">
              {answer.items.map((item) => (
                <li key={item.word} className="card">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-lg font-bold" dir="ltr">
                      {item.word}
                    </span>
                    {item.level && (
                      <span className="chip bg-accent-soft text-accent-strong">{item.level}</span>
                    )}
                  </div>
                  <p className="mt-2 text-base font-semibold" dir="auto">
                    {item.meaning}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-muted" dir="auto">
                    {item.nuance}
                  </p>
                  <p
                    className="mt-2 rounded-control bg-surface-2 px-2.5 py-2 text-sm italic"
                    dir="ltr"
                  >
                    {item.example}
                  </p>
                </li>
              ))}
            </ul>

            {answer.pairs.length > 0 && (
              <div className="card">
                <p className="muted-label">Head to head</p>
                <ul className="mt-2 space-y-2">
                  {answer.pairs.map((pair) => (
                    <li key={`${pair.a}-${pair.b}`} className="rounded-control bg-surface-2 p-2.5">
                      <p className="text-sm font-bold" dir="ltr">
                        {pair.a} <span className="text-muted">↔</span> {pair.b}
                      </p>
                      <p className="mt-1 text-sm leading-relaxed" dir="auto">
                        {pair.difference}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  )
}
