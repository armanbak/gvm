import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ChalkboardTeacher, Clock, Sparkle, Timer, Trash } from '@phosphor-icons/react'
import {
  CEFR_LEVELS,
  GEMINI_MODELS,
  MAX_REVIEW_TEXT_CHARS,
  type AiImage,
  type AiReviewInvalid,
  type AiReviewResponse,
  type AiWritingPrompt,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { SelectField, TextArea, TextField } from '../../components/ui/FormField'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { Spinner } from '../../components/ui/Spinner'
import { detailsFor, messageFor } from '../account/apiError'
import { useGenerateWritingPromptMutation, useReviewTextMutation } from '../api/apiSlice'
import { ReviewResult } from './ReviewResult'
import { SpeakingCheck } from './SpeakingCheck'
import { TextDropzone } from './TextDropzone'
import { downscaleImage, type ImageProblem } from './imageDownscale'
import {
  addReviewHistory,
  clearReviewHistory,
  loadReviewHistory,
  removeReviewHistory,
  scoreLabel,
  type ReviewHistoryEntry,
} from './reviewHistory'

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({ value: model.id, label: model.label }))

const LEVEL_OPTIONS = CEFR_LEVELS.map((level) => ({ value: level, label: level }))

const PHOTO_PROBLEMS: Record<ImageProblem, string> = {
  type: 'That file is not a photo. Choose a PNG, JPEG, WEBP or HEIC image.',
  size: 'That photo is too large. Pick one under 8 MB.',
  decode: 'Could not read that photo. Try another one.',
}

type Status = 'idle' | 'loading' | 'ready' | 'error'

type PracticeMode = 'writing' | 'speaking'

const PRACTICE_OPTIONS: { value: PracticeMode; label: string }[] = [
  { value: 'writing', label: 'Schreiben' },
  { value: 'speaking', label: 'Sprechen' },
]

function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

interface Photo {
  mimeType: AiImage['mimeType']
  data: string
  previewUrl: string
}

/**
 * The exam room: type a German text or photograph it, pick the target level,
 * and get a Goethe/telc/ÖSD-style correction with a grade — all in German.
 * Nothing is saved; the photo never leaves the review request itself.
 */
export default function ReviewPage() {
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const [reviewText, reviewState] = useReviewTextMutation()
  const [generatePrompt, promptState] = useGenerateWritingPromptMutation()
  const reduceMotion = useReducedMotion() ?? false

  const [text, setText] = useState('')
  const [mode, setMode] = useState<PracticeMode>('writing')
  const [level, setLevel] = useState('B1')
  const [model, setModel] = useState(defaultModel)
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [review, setReview] = useState<AiReviewResponse | null>(null)
  const [invalid, setInvalid] = useState<AiReviewInvalid[]>([])
  const [error, setError] = useState<string | null>(null)
  const [prompt, setPrompt] = useState<AiWritingPrompt | null>(null)
  const [promptTopic, setPromptTopic] = useState('')
  const [promptError, setPromptError] = useState<string | null>(null)
  const [remaining, setRemaining] = useState(0)
  const [timerRunning, setTimerRunning] = useState(false)
  const [history, setHistory] = useState<ReviewHistoryEntry[]>(() => loadReviewHistory())

  // The preview URL holds a blob: release it when the photo goes away.
  useEffect(() => {
    const url = photo?.previewUrl
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [photo?.previewUrl])

  // Schreiben countdown: one second at a time, stopped exactly at zero.
  useEffect(() => {
    if (!timerRunning) return
    const interval = setInterval(() => {
      setRemaining((current) => (current > 0 ? current - 1 : 0))
    }, 1000)
    return () => clearInterval(interval)
  }, [timerRunning])

  useEffect(() => {
    if (remaining === 0 && timerRunning) setTimerRunning(false)
  }, [remaining, timerRunning])

  const trimmed = text.trim()
  const busy = status === 'loading' || reviewState.isLoading || photoBusy
  const canCheck = !busy && (trimmed.length > 0 || photo !== null)

  async function handleFile(file: File | undefined): Promise<void> {
    if (!file || photoBusy) return
    setPhotoBusy(true)
    setPhotoError(null)
    try {
      const image = await downscaleImage(file)
      setPhoto((prev) => {
        if (prev) URL.revokeObjectURL(prev.previewUrl)
        return { mimeType: image.mimeType, data: image.data, previewUrl: image.previewUrl }
      })
    } catch (problem) {
      setPhotoError(
        typeof problem === 'string' && problem in PHOTO_PROBLEMS
          ? PHOTO_PROBLEMS[problem as ImageProblem]
          : 'Could not read that photo. Try another one.',
      )
    } finally {
      setPhotoBusy(false)
    }
  }

  function clearPhoto(): void {
    setPhoto((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl)
      return null
    })
    setPhotoError(null)
  }

  async function makePrompt(): Promise<void> {
    if (promptState.isLoading) return
    setPromptError(null)
    try {
      const answer = await generatePrompt({
        examLevel: level,
        writingTopic: promptTopic.trim() || undefined,
        model,
      }).unwrap()
      setPrompt(answer.writing)
      setRemaining(answer.writing.minutes * 60)
      setTimerRunning(true)
      setText('')
      setReview(null)
      setStatus('idle')
    } catch (failure) {
      setPromptError(
        messageFor(failure, 'Das Prüfungsthema konnte nicht erstellt werden. Versuch es noch einmal.'),
      )
    }
  }

  async function check(): Promise<void> {
    if (!canCheck) return
    setStatus('loading')
    setError(null)
    try {
      const answer = await reviewText({
        text: trimmed.length > 0 ? trimmed : undefined,
        image: photo ? { mimeType: photo.mimeType, data: photo.data } : undefined,
        targetLevel: level,
        model,
      }).unwrap()
      setReview(answer.review)
      setInvalid(answer.invalid ?? [])
      setStatus('ready')
      setHistory(
        addReviewHistory({
          level,
          topic: prompt?.topic ?? null,
          text: trimmed.length > 0 ? trimmed : null,
          score: answer.review.grade.score,
          examGrade: answer.review.grade.examGrade,
          review: answer.review,
          invalid: answer.invalid ?? [],
        }),
      )
    } catch (err) {
      setStatus('error')
      setError(detailsFor(err, 'The examiner could not read that. Try again.').message)
    }
  }

  function reset(): void {
    setText('')
    clearPhoto()
    setReview(null)
    setInvalid([])
    setError(null)
    setStatus('idle')
    setTimerRunning(false)
  }

  const header = (
    <>
      <PageHeader
        title="Text Check"
        description={
          mode === 'writing'
            ? 'Write German or photograph it — the examiner marks every mistake and grades it.'
            : 'Speak German — generate an exam topic with a timer, record a presentation or read a sentence, and get an examiner’s transcript and feedback.'
        }
      />

      <div className="mb-4">
        <SegmentedControl
          name="review-practice"
          label="Practice skill"
          options={PRACTICE_OPTIONS}
          value={mode}
          onChange={setMode}
        />
      </div>
    </>
  )

  if (mode === 'speaking') {
    return (
      <>
        {header}
        <SpeakingCheck />
      </>
    )
  }

  return (
    <>
      {header}

      {status !== 'ready' && (
        <motion.form
          initial={reduceMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          className="card space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void check()
          }}
        >
          <div>
            <SegmentedControl
              name="review-level"
              label="Your target level"
              options={LEVEL_OPTIONS}
              value={level}
              onChange={setLevel}
            />
            <p className="mt-1 text-sm text-muted">
              The grade is calibrated to {level}: the same text scores higher at A1 than at C1.
            </p>
          </div>

          <div className="rounded-control border border-border bg-surface-2 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-semibold">
                <Clock size={18} weight="bold" />
                Schreiben practice prompt
              </p>
              {prompt && (
                <p
                  className={[
                    'flex items-center gap-1 font-mono text-lg font-bold',
                    remaining === 0 ? 'text-danger' : 'text-text',
                  ].join(' ')}
                  role="timer"
                  aria-label={`${formatClock(remaining)} remaining`}
                >
                  <Timer size={18} weight="bold" />
                  {formatClock(remaining)}
                </p>
              )}
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
              <TextField
                label="Theme (optional)"
                value={promptTopic}
                onChange={setPromptTopic}
                placeholder="Umwelt, Wohnen, Arbeit …"
              />
              <div className="flex items-end">
                <button
                  type="button"
                  className="btn btn-outline w-full"
                  disabled={promptState.isLoading}
                  onClick={() => void makePrompt()}
                >
                  {promptState.isLoading ? <Spinner size={16} /> : <Sparkle size={16} weight="bold" />}
                  {promptState.isLoading ? 'Writing…' : 'Generate topic'}
                </button>
              </div>
            </div>
            {promptError && (
              <p role="alert" className="mt-2 text-sm text-danger">
                {promptError}
              </p>
            )}
            {prompt && (
              <div className="mt-3 space-y-2 border-t border-border pt-3" lang="de">
                <p className="font-bold">{prompt.topic}</p>
                <p className="text-base">{prompt.situation}</p>
                <ol className="list-decimal space-y-1 pl-5 text-base">
                  {prompt.tasks.map((task, index) => (
                    <li key={index}>
                      {task.instruction}
                      {task.points !== null && (
                        <span className="ml-1 text-sm text-muted">({task.points} Punkte)</span>
                      )}
                    </li>
                  ))}
                </ol>
                <p className="text-sm text-muted">
                  Write at least {prompt.minWords} words. The timer runs for {prompt.minutes}{' '}
                  minutes.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setTimerRunning((running) => !running)}
                  >
                    {timerRunning ? 'Pause timer' : 'Start timer'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => {
                      setRemaining(prompt.minutes * 60)
                      setTimerRunning(false)
                    }}
                  >
                    Reset timer
                  </button>
                </div>
              </div>
            )}
          </div>

          <TextArea
            label="German text"
            value={text}
            rows={6}
            maxLength={MAX_REVIEW_TEXT_CHARS}
            placeholder={'Gestern ich habe ein schönes Film gesehen …'}
            onChange={setText}
          />
          <p className="muted-label">
            {trimmed.length === 0
              ? 'Type your text, add a photo, or both.'
              : `${trimmed.length} of ${MAX_REVIEW_TEXT_CHARS} characters`}
          </p>

          <div>
            <span className="muted-label mb-1.5 block">Photo (optional)</span>
            <TextDropzone
              previewUrl={photo?.previewUrl ?? null}
              disabled={busy}
              onFile={(file) => void handleFile(file)}
              onClear={clearPhoto}
            />
            {photoBusy && (
              <p className="mt-2 flex items-center gap-2 text-base text-muted" role="status">
                <Spinner size={16} />
                Preparing the photo…
              </p>
            )}
            {photoError && (
              <p className="mt-1 text-base text-danger" role="alert">
                {photoError}
              </p>
            )}
          </div>

          <SelectField label="Model" value={model} options={MODEL_OPTIONS} onChange={setModel} />

          <button type="submit" className="btn btn-primary w-full" disabled={!canCheck}>
            <Sparkle size={18} weight="bold" />
            {status === 'loading' ? 'The examiner is reading…' : 'Check my text'}
          </button>
        </motion.form>
      )}

      <div className="mt-4">
        {status === 'idle' && (
          <EmptyState icon={ChalkboardTeacher} title="Nothing to grade yet">
            Write a few German sentences above — or photograph a page — and press Check my text.
            Every grammar and vocabulary mistake comes back with a correction, in German.
          </EmptyState>
        )}

        {status === 'loading' && (
          <div className="space-y-2" role="status" aria-label="Checking your text">
            {[0, 1].map((skeleton) => (
              <div key={skeleton} className="card space-y-2" aria-hidden="true">
                <div className="h-5 w-2/5 animate-pulse rounded-control bg-surface-2" />
                <div className="h-4 w-full animate-pulse rounded-control bg-surface-2" />
                <div className="h-4 w-3/4 animate-pulse rounded-control bg-surface-2" />
              </div>
            ))}
          </div>
        )}

        {status === 'error' && (
          <div role="alert" className="field-error card">
            <p>{error ?? 'The examiner could not read that. Try again.'}</p>
            <button type="button" className="btn btn-outline mt-3 w-full" onClick={() => void check()}>
              Try again
            </button>
          </div>
        )}

        {status === 'ready' && review && (
          <ReviewResult review={review} invalid={invalid} onReset={reset} />
        )}

        {history.length > 0 && (
          <section className="card mt-3 space-y-2" aria-labelledby="review-history-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="review-history-heading" className="text-lg font-bold">
                Verlauf
              </h2>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  clearReviewHistory()
                  setHistory([])
                }}
              >
                <Trash size={16} />
                Alles löschen
              </button>
            </div>
            <ul className="divide-y divide-border">
              {history.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-center gap-2 py-2">
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => {
                      setReview(entry.review)
                      setInvalid(entry.invalid)
                      setLevel(entry.level)
                      setStatus('ready')
                    }}
                  >
                    <span className="block font-semibold">
                      {entry.topic ?? 'Freies Schreiben'} · {entry.level}
                    </span>
                    <span className="block text-sm text-muted">
                      {new Date(entry.createdAt).toLocaleString('de-DE')} · {entry.score} von 100 ·{' '}
                      {scoreLabel(entry.score)}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    aria-label="Eintrag löschen"
                    onClick={() => setHistory(removeReviewHistory(entry.id))}
                  >
                    <Trash size={16} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  )
}
