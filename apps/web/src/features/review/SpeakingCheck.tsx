import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Microphone, Sparkle } from '@phosphor-icons/react'
import {
  EXAM_LEVELS,
  EXAM_PROVIDERS,
  EXAM_PROVIDER_LABELS,
  GEMINI_MODELS,
  MAX_SPEECH_TARGET_CHARS,
  type AiSpeechInvalid,
  type AiSpeechResponse,
  type ExamLevel,
  type ExamProvider,
  type SpeechMode,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { EmptyState } from '../../components/ui/EmptyState'
import { SelectField, TextArea, TextField } from '../../components/ui/FormField'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { Spinner } from '../../components/ui/Spinner'
import { detailsFor } from '../account/apiError'
import { useSpeakReviewMutation } from '../api/apiSlice'
import { AudioRecorder, type LocalRecording } from './AudioRecorder'
import { SpeakingResult } from './SpeakingResult'

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({ value: model.id, label: model.label }))

const LEVEL_OPTIONS = EXAM_LEVELS.map((level) => ({ value: level, label: level }))

const PROVIDER_OPTIONS = EXAM_PROVIDERS.map((provider) => ({
  value: provider,
  label: EXAM_PROVIDER_LABELS[provider],
}))

const MODE_OPTIONS: { value: SpeechMode; label: string }[] = [
  { value: 'presentation', label: 'Präsentation' },
  { value: 'pronunciation', label: 'Aussprache' },
]

type Status = 'idle' | 'loading' | 'ready' | 'error'

/**
 * Speaking practice beside the text check: record a short exam-style
 * presentation or read a sentence aloud, and get a transcript plus examiner
 * feedback. The audio goes to Gemini once; nothing is stored.
 */
export function SpeakingCheck() {
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const [speak, speakState] = useSpeakReviewMutation()
  const reduceMotion = useReducedMotion() ?? false

  const [mode, setMode] = useState<SpeechMode>('presentation')
  const [level, setLevel] = useState<ExamLevel>('B1')
  const [provider, setProvider] = useState<ExamProvider>('goethe')
  const [topic, setTopic] = useState('')
  const [target, setTarget] = useState('')
  const [model, setModel] = useState(defaultModel)
  const [recording, setRecording] = useState<LocalRecording | null>(null)
  const [status, setStatus] = useState<Status>('idle')
  const [speech, setSpeech] = useState<AiSpeechResponse | null>(null)
  const [invalid, setInvalid] = useState<AiSpeechInvalid[]>([])
  const [error, setError] = useState<string | null>(null)

  const busy = status === 'loading' || speakState.isLoading
  const trimmedTarget = target.trim()
  const canCheck =
    !busy && recording !== null && (mode === 'presentation' || trimmedTarget.length > 0)

  async function check(): Promise<void> {
    if (!canCheck || !recording) return
    setStatus('loading')
    setError(null)
    try {
      const answer = await speak({
        audio: {
          mimeType: recording.mimeType,
          data: recording.data,
          ...(recording.durationSeconds !== undefined
            ? { durationSeconds: recording.durationSeconds }
            : {}),
        },
        speechMode: mode,
        ...(mode === 'presentation'
          ? { examTheme: topic.trim() || undefined }
          : { speechTarget: trimmedTarget }),
        examLevel: level,
        examProvider: provider,
        model,
      }).unwrap()
      setSpeech(answer.speech)
      setInvalid(answer.invalid ?? [])
      setStatus('ready')
    } catch (err) {
      setStatus('error')
      setError(detailsFor(err, 'The examiner could not hear that. Try again.').message)
    }
  }

  function reset(): void {
    setSpeech(null)
    setInvalid([])
    setError(null)
    setRecording(null)
    setStatus('idle')
  }

  return (
    <div className="space-y-4">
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
          <SegmentedControl
            name="speech-mode"
            label="Speaking task"
            options={MODE_OPTIONS}
            value={mode}
            onChange={(next) => {
              setMode(next)
              setSpeech(null)
              setStatus('idle')
              setError(null)
            }}
          />
          <p className="text-sm text-muted">
            {mode === 'presentation'
              ? 'Record a 2–4 minute talk on an everyday topic, like the Präsentation task in a Goethe/ÖSD exam.'
              : 'Read the sentence aloud. The examiner compares what you said with the target and comments on audible pronunciation.'}
          </p>

          <SegmentedControl
            name="speech-level"
            label="Target level"
            options={LEVEL_OPTIONS}
            value={level}
            onChange={setLevel}
          />

          <SelectField
            label="Exam"
            value={provider}
            options={PROVIDER_OPTIONS}
            onChange={(value) => setProvider(value as ExamProvider)}
          />

          {mode === 'presentation' ? (
            <TextField
              label="Topic (optional)"
              value={topic}
              onChange={setTopic}
              placeholder="Mein Lieblingshobby, Umwelt, Wohnen …"
            />
          ) : (
            <TextArea
              label="Sentence to read"
              value={target}
              rows={3}
              maxLength={MAX_SPEECH_TARGET_CHARS}
              placeholder="Am Wochenende probiere ich neue Rezepte aus, manchmal zusammen mit Freunden."
              onChange={setTarget}
            />
          )}

          <AudioRecorder
            recording={recording}
            onChange={setRecording}
            disabled={busy}
            label={mode === 'presentation' ? 'Record presentation' : 'Record sentence'}
          />

          <SelectField label="Model" value={model} options={MODEL_OPTIONS} onChange={setModel} />

          <button type="submit" className="btn btn-primary w-full" disabled={!canCheck}>
            <Sparkle size={18} weight="bold" />
            {status === 'loading' ? 'The examiner is listening…' : 'Check my speaking'}
          </button>
        </motion.form>
      )}

      <div>
        {status === 'idle' && (
          <EmptyState icon={Microphone} title="Nothing to listen to yet">
            Record a short presentation or read a sentence aloud, then press Check my speaking. You
            get a faithful transcript, an exam-style grade and concrete fixes.
          </EmptyState>
        )}

        {status === 'loading' && (
          <div className="space-y-2" role="status" aria-label="Listening to your recording">
            {[0, 1].map((skeleton) => (
              <div key={skeleton} className="card space-y-2" aria-hidden="true">
                <div className="h-5 w-2/5 animate-pulse rounded-control bg-surface-2" />
                <div className="h-4 w-full animate-pulse rounded-control bg-surface-2" />
                <div className="h-4 w-3/4 animate-pulse rounded-control bg-surface-2" />
              </div>
            ))}
            <p className="flex items-center gap-2 text-base text-muted">
              <Spinner size={16} />
              Transcribing and marking the recording…
            </p>
          </div>
        )}

        {status === 'error' && (
          <div role="alert" className="field-error card">
            <p>{error ?? 'The examiner could not hear that. Try again.'}</p>
            <button
              type="button"
              className="btn btn-outline mt-3 w-full"
              onClick={() => void check()}
            >
              Try again
            </button>
          </div>
        )}

        {status === 'ready' && speech && (
          <SpeakingResult speech={speech} invalid={invalid} onReset={reset} />
        )}
      </div>
    </div>
  )
}
