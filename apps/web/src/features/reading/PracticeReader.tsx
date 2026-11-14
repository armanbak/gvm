import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle, ListPlus, Sparkle, Trash, X, XCircle } from '@phosphor-icons/react'
import { CEFR_LEVELS, type AiReadingResponse, type SavedReadingText } from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { SelectField, TextField } from '../../components/ui/FormField'
import { Spinner } from '../../components/ui/Spinner'
import { messageFor } from '../account/apiError'
import {
  useDeleteReadingTextMutation,
  useGeneratePersianOnlyMutation,
  useGenerateReadingTextMutation,
  useListSavedReadingTextsQuery,
  useSaveReadingTextMutation,
} from '../api/apiSlice'
import { AiDialog } from '../ai/AiDialog'
import { beginInteractiveAi, endInteractiveAi } from '../video/aiActivity'
import { readPersianCache, writePersianCache } from '../video/persianCache'
import {
  clearReaderQueue,
  loadReaderQueue,
  removeReaderQueue,
  toggleReaderQueue,
} from './readerQueue'
import {
  normalizeReadingWord,
  readingCacheKey,
  sentenceAround,
  tokenizeReading,
  type ReadingToken,
} from './readingText'
import { useReadingPrefetch } from './useReadingPrefetch'

const LEVEL_OPTIONS = CEFR_LEVELS.map((level) => ({ value: level, label: level }))

interface Bubble {
  word: string
  sentence: string
  persian: string | null
  note: string | null
  loading: boolean
  error: string | null
}

/**
 * AI reading practice inside the reading room: an original exam-style text at
 * the chosen level, tap-to-translate Persian bubbles and a scored
 * comprehension quiz. Nothing here touches the shelf.
 */
export function PracticeReader() {
  const [generate, generateState] = useGenerateReadingTextMutation()
  const [translateWord] = useGeneratePersianOnlyMutation()
  const bubbleModel = useAppSelector((state) => state.settings.bubbleModel)
  const [saveReading, saveState] = useSaveReadingTextMutation()
  const [deleteReading] = useDeleteReadingTextMutation()
  const { data: savedData } = useListSavedReadingTextsQuery()
  const savedTexts = savedData?.saved ?? []
  const [savedId, setSavedId] = useState<string | null>(null)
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
  /** Token the reader has reached; the prefetch window starts here. */
  const [frontier, setFrontier] = useState(0)
  const requestId = useRef(0)

  const tokens = useMemo(() => (passage ? tokenizeReading(passage.text) : []), [passage])
  const readingKey = useMemo(() => (passage ? readingCacheKey(passage) : null), [passage])
  const highlighted = useMemo(
    () => new Set(queue.map((entry) => entry.toLocaleLowerCase('de'))),
    [queue],
  )

  // The sentence each passage word came from, so saving a tapped word carries
  // the context that lets the model pick the right sense.
  const contextsByWord = useMemo(() => {
    const map: Record<string, string> = {}
    if (!passage) return map
    for (const token of tokens) {
      const word = normalizeReadingWord(token.text)
      const key = word.toLocaleLowerCase('de')
      if (!word || map[key]) continue
      map[key] = sentenceAround(passage.text, token.start)
    }
    return map
  }, [passage, tokens])

  const aiContexts = useMemo(() => {
    const map = { ...contextsByWord }
    if (bubble) map[bubble.word.toLocaleLowerCase('de')] = bubble.sentence
    return map
  }, [bubble, contextsByWord])

  const currentSaved = savedTexts.find((entry) => entry.id === savedId) ?? null

  useReadingPrefetch({ text: passage?.text ?? null, readingKey, frontier })

  useEffect(() => {
    setBubble(null)
    setAnswers({})
    setSubmitted(false)
    setFrontier(0)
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
      setSavedId(null)
    } catch (failure) {
      setError(
        messageFor(failure, 'Der Lesetext konnte nicht erstellt werden. Versuch es noch einmal.'),
      )
    }
  }

  async function saveCurrent(): Promise<void> {
    if (!passage || saveState.isLoading) return
    setError(null)
    try {
      const answer = await saveReading({ reading: passage, topic: topic.trim() }).unwrap()
      setSavedId(answer.saved.id)
    } catch (failure) {
      setError(messageFor(failure, 'Der Lesetext konnte nicht gespeichert werden.'))
    }
  }

  function openSaved(entry: SavedReadingText): void {
    setPassage(entry.reading)
    setLevel(entry.reading.level)
    setTopic(entry.topic)
    setSavedId(entry.id)
    setError(null)
  }

  async function removeSaved(entry: SavedReadingText): Promise<void> {
    try {
      await deleteReading(entry.id).unwrap()
      if (savedId === entry.id) setSavedId(null)
    } catch (failure) {
      setError(messageFor(failure, 'Der gespeicherte Lesetext konnte nicht gelöscht werden.'))
    }
  }

  async function tapWord(token: ReadingToken, index: number): Promise<void> {
    if (!passage) return
    const word = normalizeReadingWord(token.text)
    if (!word) return
    setFrontier(index)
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

    // A prefetched answer opens instantly, exactly like Watch. The cache is
    // keyed by word + sentence, so a different sense still asks the model.
    const cached = readPersianCache(readingKey, word, sentence, bubbleModel)
    if (cached?.persian) {
      setBubble({
        word,
        sentence,
        persian: cached.persian,
        note: cached.persianNote ?? null,
        loading: false,
        error: null,
      })
      return
    }

    setBubble({ word, sentence, persian: null, note: null, loading: true, error: null })
    beginInteractiveAi()
    try {
      const answer = await translateWord({
        selection: word,
        context: sentence,
        model: bubbleModel,
      }).unwrap()
      if (requestId.current !== id) return
      writePersianCache(
        readingKey,
        word,
        sentence,
        {
          persian: answer.persian,
          persianNote: answer.persianNote ?? null,
          error: null,
          source: 'ai',
        },
        bubbleModel,
      )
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
    } finally {
      endInteractiveAi()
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
        Erzeuge einen neuen Lesetext auf deinem Niveau. Tippe ein Wort für die persische Bedeutung
        und beantworte danach die Verständnisfragen.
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

      {savedTexts.length > 0 && (
        <details className="rounded-control border border-border bg-surface-2 p-3">
          <summary className="cursor-pointer text-base font-semibold">
            Gespeicherte Texte ({savedTexts.length})
          </summary>
          <ul className="mt-3 divide-y divide-border">
            {savedTexts.map((entry) => (
              <li key={entry.id} className="flex items-center gap-2 py-1.5">
                <button
                  type="button"
                  className="min-w-0 flex-1 break-words text-left font-semibold hover:text-accent-strong"
                  onClick={() => openSaved(entry)}
                >
                  {entry.title}
                </button>
                <span className="muted-label">{entry.level}</span>
                <button
                  type="button"
                  className="icon-btn h-8 w-8"
                  aria-label={`${entry.title} löschen`}
                  onClick={() => void removeSaved(entry)}
                >
                  <Trash size={15} />
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {passage && (
        <div className="space-y-4 border-t border-border pt-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-md font-bold">{passage.title}</h3>
              <p className="muted-label">{passage.level}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {currentSaved ? (
                <Link
                  className="btn btn-outline min-h-9 px-3 text-sm"
                  to={`/library/section/${currentSaved.sectionId}`}
                >
                  Wortliste öffnen
                </Link>
              ) : (
                <button
                  type="button"
                  className="btn btn-outline min-h-9 px-3 text-sm"
                  disabled={saveState.isLoading}
                  onClick={() => void saveCurrent()}
                >
                  {saveState.isLoading ? <Spinner size={16} /> : null}
                  Text speichern
                </button>
              )}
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
              const word = normalizeReadingWord(token.text)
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
                    onClick={() => void tapWord(token, index)}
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
                    const showState =
                      submitted && (selected || optionIndex === question.answerIndex)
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
        initialContexts={aiContexts}
        sectionIds={currentSaved ? [currentSaved.sectionId] : []}
        sectionName={currentSaved?.title}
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
