import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ChalkboardTeacher, Sparkle } from '@phosphor-icons/react'
import {
  CEFR_LEVELS,
  GEMINI_MODELS,
  MAX_REVIEW_TEXT_CHARS,
  type AiImage,
  type AiReviewInvalid,
  type AiReviewResponse,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { SelectField, TextArea } from '../../components/ui/FormField'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { Spinner } from '../../components/ui/Spinner'
import { detailsFor } from '../account/apiError'
import { useReviewTextMutation } from '../api/apiSlice'
import { ReviewResult } from './ReviewResult'
import { TextDropzone } from './TextDropzone'
import { downscaleImage, type ImageProblem } from './imageDownscale'

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({ value: model.id, label: model.label }))

const LEVEL_OPTIONS = CEFR_LEVELS.map((level) => ({ value: level, label: level }))

const PHOTO_PROBLEMS: Record<ImageProblem, string> = {
  type: 'That file is not a photo. Choose a PNG, JPEG, WEBP or HEIC image.',
  size: 'That photo is too large. Pick one under 8 MB.',
  decode: 'Could not read that photo. Try another one.',
}

type Status = 'idle' | 'loading' | 'ready' | 'error'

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
  const reduceMotion = useReducedMotion() ?? false

  const [text, setText] = useState('')
  const [level, setLevel] = useState('B1')
  const [model, setModel] = useState(defaultModel)
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [review, setReview] = useState<AiReviewResponse | null>(null)
  const [invalid, setInvalid] = useState<AiReviewInvalid[]>([])
  const [error, setError] = useState<string | null>(null)

  // The preview URL holds a blob: release it when the photo goes away.
  useEffect(() => {
    const url = photo?.previewUrl
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [photo?.previewUrl])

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
  }

  return (
    <>
      <PageHeader
        title="Text Check"
        description="Write German or photograph it — the examiner marks every mistake and grades it."
      />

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
      </div>
    </>
  )
}
