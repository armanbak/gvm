import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle, ListPlus, Sparkle, Trash, X, XCircle } from '@phosphor-icons/react'
import {
  CEFR_LEVELS,
  type AiReadingResponse,
} from '@wortschatz/shared'
import { SelectField, TextField } from '../../components/ui/FormField'
import { Spinner } from '../../components/ui/Spinner'
import { messageFor } from '../account/apiError'
import {
  useGeneratePersianOnlyMutation,
  useGenerateReadingTextMutation,
} from '../api/apiSlice'
import { AiDialog } from '../ai/AiDialog'
import {
  clearReaderQueue,
  loadReaderQueue,
  removeReaderQueue,
  toggleReaderQueue,
} from './readerQueue'

const LEVEL_OPTIONS = CEFR_LEVELS.map((level) => ({ value: level, label: level }))

interface Token {
  text: string
  start: number
}

interface Bubble {
  word: string
  sentence: string
  persian: string | null
  note: string | null
  loading: boolean
  error: string | null
}

/** Split on whitespace while keeping the original offsets for sentence lookup. */
function tokenize(text: string): Token[] {
  const tokens: Token[] = []
  let cursor = 0
  for (const part of text.split(/(\s+)/)) {
    if (part && !/^\s+$/.test(part)) tokens.push({ text: part, start: cursor })
    cursor += part.length
  }
  return tokens
}

function sentenceAround(text: string, position: number): string {
  const starts = [0]
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '.' || text[i] === '!' || text[i] === '?') {
      if (i + 1 < text.length && text[i + 1] !== ' ' && text[i + 1] !== '\n') continue
      starts.push(i + 1)
    }
  }
  let start = 0
  let end = text.length
  for (let i = 0; i < starts.length; i += 1) {
    if (starts[i]! <= position) start = starts[i]!
    else {
      end = starts[i]!
      break
    }
  }
  return text.slice(start, end).trim()
}

function normalizeWord(value: string): string {
  return value.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')
}

/**
 * AI reading practice inside the reading room: an original exam-style text at
 * the chosen level, tap-to-translate Persian bubbles and a scored
 * comprehension quiz. Nothing here touches the shelf.
 */
export function PracticeReader() {
  const [generate, generateState] = useGenerateReadingTextMutation()
  const [translateWord] = useGeneratePersianOnlyMutation()
  const [level, setLevel] = useState('B1')
  const [topic, setTopic] = useState('')
  const [passage, setPassage] = useState<AiReadingResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [bubble, setBubble] = useState<Bubble | null>(null)
  const [queue, setQueue] = useState<string[]>(() => loadReaderQueue())
  const [queueOpen, setQueueOpen] = useState(false)
  const [answers, setAnswers] = useState<Record<number, number>>({})
  const [submitted, setSubmitted] = useState(false)
  const [aiWord, setAiWord] = useState<string | null>(null)
  const [aiFromQueue, setAiFromQueue] = useState(false)
  const requestId = useRef(0)

  const tokens = useMemo(() => (passage ? tokenize(passage.text) : []), [passage])
  const highlighted = useMemo(
    () => new Set(queue.map((entry) => entry.toLocaleLowerCase('de'))),
    [queue],
  )

  useEffect(() => {
    setBubble(null)
    setAnswers({})
    setSubmitted(false)
  }, [passage])

  async function run(): Promise<void> {
    if (generateState.isLoading) return
    setError(null)
    try {
      const answer = await generate({
        readingLevel: level,
        readingTopic: topic.trim() || undefined,
      }).unwrap()
      setPassage(answer.reading)
    } catch (failure) {
      setError(messageFor(failure, 'Der Lesetext konnte nicht erstellt werden. Versuch es noch einmal.'))
    }
  }

  async function tapWord(token: Token): Promise<void> {
    if (!passage) return
    const word = normalizeWord(token.text)
    if (!word) return
    // One tap collects the word and shows its meaning; the next tap on the
    // same word removes it from the reading list again, like Watch.
    const toggled = toggleReaderQueue(word)
    setQueue(toggled.queue)
    if (!toggled.added) {
      // Invalidate a translation still in flight for this word, so it cannot
      // pop the bubble back open after the word was removed.
      requestId.current += 1
      setBubble((current) =>
        current && current.word.toLocaleLowerCase('de') === word.toLocaleLowerCase('de')
          ? null
          : current,
      )
      return
    }
    const sentence = sentenceAround(passage.text, token.start)
    const id = requestId.current + 1
    requestId.current = id
    setBubble({ word, sentence, persian: null, note: null, loading: true, error: null })
    try {
      const answer = await translateWord({ selection: word, context: sentence }).unwrap()
      if (requestId.current !== id) return
      setBubble({
        word,
        sentence,
        persian: answer.persian,
        note: answer.persianNote ?? null,
        loading: false,
        error: null,
      })
    } catch {
      if (requestId.current !== id) return
      setBubble({
        word,
        sentence,
        persian: null,
        note: null,
        loading: false,
        error: 'Keine Übersetzung gefunden.',
      })
    }
  }

  const score = passage
    ? passage.questions.reduce(
        (total, question, index) => total + (answers[index] === question.answerIndex ? 1 : 0),
        0,
      )
    : 0

  return (
    <section aria-labelledby="practice-heading" className="card space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="practice-heading" className="text-lg font-bold">
          Lesetraining
        </h2>
        <span className="muted-label">Goethe/telc/ÖSD-Stil · KI-generiert</span>
      </div>
      <p className="text-base text-muted">
        Erzeuge einen neuen Lesetext auf deinem Niveau. Tippe ein Wort für die persische
        Bedeutung und beantworte danach die Verständnisfragen.
      </p>

      <div className="grid gap-3 sm:grid-cols-[8rem_1fr_auto]">
        <SelectField label="Niveau" value={level} options={LEVEL_OPTIONS} onChange={setLevel} />
        <TextField
          label="Thema (optional)"
          value={topic}
          onChange={setTopic}
          placeholder="Umwelt, Reisen, Arbeit …"
        />
        <div className="flex items-end">
          <button
            type="button"
            className="btn btn-primary w-full"
            disabled={generateState.isLoading}
            onClick={() => void run()}
          >
            {generateState.isLoading ? <Spinner size={16} /> : <Sparkle size={17} weight="bold" />}
            {generateState.isLoading ? 'Wird geschrieben…' : 'Text erzeugen'}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}

      {passage && (
        <div className="space-y-4 border-t border-border pt-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-md font-bold">{passage.title}</h3>
              <p className="muted-label">{passage.level}</p>
            </div>
            <button
              type="button"
              className="icon-btn relative h-9 w-9 shrink-0"
              aria-label={`Leseliste (${queue.length})`}
              aria-pressed={queueOpen}
              onClick={() => setQueueOpen((open) => !open)}
            >
              <ListPlus size={18} />
              {queue.length > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-strong px-1 text-[10px] font-bold text-white">
                  {queue.length > 9 ? '9+' : queue.length}
                </span>
              )}
            </button>
          </div>

          {queueOpen && (
            <div className="card space-y-2" aria-labelledby="practice-queue-heading">
              <div className="flex items-center justify-between gap-2">
                <h4 id="practice-queue-heading" className="text-md font-bold">
                  Leseliste
                </h4>
                <span className="muted-label">{queue.length} gesammelt</span>
              </div>
              {queue.length === 0 ? (
                <p className="text-base text-muted">
                  Tippe beim Lesen auf ein Wort. Es landet hier, bis du es in die Wortliste
                  übernimmst. Ein zweiter Tipp entfernt es wieder.
                </p>
              ) : (
                <>
                  <ul className="divide-y divide-border">
                    {queue.map((entry) => (
                      <li key={entry} className="flex items-center gap-2 py-1.5">
                        <span className="min-w-0 flex-1 break-words">{entry}</span>
                        <button
                          type="button"
                          className="icon-btn h-8 w-8"
                          aria-label={`${entry} entfernen`}
                          onClick={() => setQueue(removeReaderQueue(entry))}
                        >
                          <X size={15} />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        setAiFromQueue(true)
                        setAiWord(queue.join('\n'))
                      }}
                    >
                      <Sparkle size={16} weight="bold" />
                      Alle mit KI ausarbeiten
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => {
                        clearReaderQueue()
                        setQueue([])
                      }}
                    >
                      <Trash size={16} />
                      Leeren
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          <p className="text-lg leading-relaxed" lang="de">
            {tokens.map((token, index) => {
              const word = normalizeWord(token.text)
              const key = `${token.start}-${index}`
              if (!word) return <span key={key}>{token.text} </span>
              const isMarked = highlighted.has(word.toLocaleLowerCase('de'))
              return (
                <span key={key}>
                  <button
                    type="button"
                    className={[
                      'rounded-sm px-0.5 text-left transition-colors',
                      isMarked ? 'bg-accent-soft text-accent-strong' : 'hover:bg-surface-2',
                    ].join(' ')}
                    onClick={() => void tapWord(token)}
                  >
                    {token.text}
                  </button>{' '}
                </span>
              )
            })}
          </p>

          {bubble && (
            <div className="rounded-control border border-border bg-surface-2 p-3" role="status">
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold">{bubble.word}</p>
                <button
                  type="button"
                  className="btn btn-ghost h-8 px-2 text-sm"
                  onClick={() => setBubble(null)}
                >
                  Schließen
                </button>
              </div>
              {bubble.loading && (
                <p className="mt-1 flex items-center gap-2 text-sm text-muted">
                  <Spinner size={16} /> Wird übersetzt …
                </p>
              )}
              {bubble.error && <p className="mt-1 text-sm text-danger">{bubble.error}</p>}
              {bubble.persian && <p className="fa mt-1 text-text">{bubble.persian}</p>}
              {bubble.note && <p className="fa mt-1 text-sm text-muted">{bubble.note}</p>}
              <button
                type="button"
                className="btn btn-outline mt-2"
                onClick={() => {
                  setAiFromQueue(false)
                  setAiWord(bubble.word)
                }}
              >
                In die Wortliste
              </button>
            </div>
          )}

          <div className="space-y-3 border-t border-border pt-4">
            <h3 className="text-md font-bold">Verständnisfragen</h3>
            {passage.questions.map((question, index) => {
              const chosen = answers[index]
              const correct = chosen === question.answerIndex
              return (
                <fieldset key={index} className="space-y-2">
                  <legend className="font-semibold">
                    {index + 1}. {question.question}
                  </legend>
                  {question.options.map((option, optionIndex) => {
                    const selected = chosen === optionIndex
                    const showState = submitted && (selected || optionIndex === question.answerIndex)
                    return (
                      <label
                        key={optionIndex}
                        className={[
                          'flex cursor-pointer items-start gap-2 rounded-control border p-2 text-base',
                          showState && optionIndex === question.answerIndex
                            ? 'border-success bg-success-soft'
                            : showState && selected
                              ? 'border-danger bg-danger-soft'
                              : selected
                                ? 'border-accent bg-accent-soft'
                                : 'border-border',
                        ].join(' ')}
                      >
                        <input
                          type="radio"
                          name={`reading-question-${index}`}
                          className="mt-1"
                          checked={selected}
                          disabled={submitted}
                          onChange={() =>
                            setAnswers((current) => ({ ...current, [index]: optionIndex }))
                          }
                        />
                        <span>{option}</span>
                        {showState && optionIndex === question.answerIndex && (
                          <CheckCircle size={18} weight="fill" className="ml-auto text-success" />
                        )}
                        {showState && selected && optionIndex !== question.answerIndex && (
                          <XCircle size={18} weight="fill" className="ml-auto text-danger" />
                        )}
                      </label>
                    )
                  })}
                  {submitted && question.explanation && (
                    <p className="text-sm text-muted">{question.explanation}</p>
                  )}
                  {submitted && !correct && chosen !== undefined && (
                    <p className="text-sm text-danger">Diese Antwort ist nicht richtig.</p>
                  )}
                </fieldset>
              )
            })}

            {!submitted ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={Object.keys(answers).length < passage.questions.length}
                onClick={() => setSubmitted(true)}
              >
                Antworten prüfen
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-md font-bold">
                  {score} von {passage.questions.length} richtig
                </p>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    setAnswers({})
                    setSubmitted(false)
                  }}
                >
                  Noch einmal
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <AiDialog
        open={aiWord !== null}
        onOpenChange={(open) => {
          if (!open) setAiWord(null)
        }}
        mode="save"
        initial={aiWord ?? ''}
        onSaved={() => {
          if (!aiFromQueue) return
          clearReaderQueue()
          setQueue([])
          setAiFromQueue(false)
        }}
        saveLabel="In die Wortliste speichern"
      />
    </section>
  )
}
