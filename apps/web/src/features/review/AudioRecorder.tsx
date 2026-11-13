import { useEffect, useRef, useState } from 'react'
import { Microphone, Stop, Trash, UploadSimple } from '@phosphor-icons/react'
import {
  MAX_SPEECH_AUDIO_CHARS,
  MAX_SPEECH_SECONDS,
  type AiAudio,
  type SpeechAudioMimeType,
} from '@wortschatz/shared'
import { Spinner } from '../../components/ui/Spinner'

/** A recording held in memory until the review request is sent. */
export interface LocalRecording extends AiAudio {
  /** Object URL for the inline player; revoked when the recording is replaced. */
  url: string
}

interface AudioRecorderProps {
  recording: LocalRecording | null
  onChange: (recording: LocalRecording | null) => void
  disabled?: boolean
  /** Label for the record button, e.g. "Record presentation". */
  label?: string
}

/**
 * Browser recorder for spoken practice. Chrome/Firefox record WebM/Ogg and
 * Safari records MP4; all three go to Gemini as inline audio. A file upload is
 * offered too, so a desktop without a working microphone is not a dead end.
 */
export function AudioRecorder({
  recording,
  onChange,
  disabled = false,
  label = 'Record',
}: AudioRecorderProps) {
  const [phase, setPhase] = useState<'idle' | 'recording' | 'processing'>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [errorDetail, setErrorDetail] = useState<string | null>(null)
  const [policyBlocked, setPolicyBlocked] = useState(false)
  const [embedded, setEmbedded] = useState(false)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<number | null>(null)
  const startedAtRef = useRef(0)
  const recordingRef = useRef<LocalRecording | null>(recording)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  // Keep the latest value visible to the stop handler without re-binding it.
  recordingRef.current = recording

  // A document keeps the Permissions-Policy it was loaded with, so a tab left
  // open across a deploy can stay blocked until it is reloaded. Chromium
  // exposes the verdict; other browsers simply skip the hint.
  useEffect(() => {
    const inFrame = window.self !== window.top
    setEmbedded(inFrame)
    const featurePolicy = (
      document as Document & { featurePolicy?: { allowsFeature(feature: string): boolean } }
    ).featurePolicy
    try {
      if (featurePolicy && !featurePolicy.allowsFeature('microphone')) setPolicyBlocked(true)
    } catch {
      // Deprecated API; no hint when it is unavailable.
    }
  }, [])

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current)
      if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
      streamRef.current?.getTracks().forEach((track) => track.stop())
      const url = recordingRef.current?.url
      if (url) URL.revokeObjectURL(url)
    }
  }, [])

  function releaseRecorder(): void {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    recorderRef.current = null
  }

  function clear(): void {
    releaseRecorder()
    if (recordingRef.current) URL.revokeObjectURL(recordingRef.current.url)
    onChangeRef.current(null)
    setPhase('idle')
    setElapsed(0)
    setError(null)
    setErrorDetail(null)
  }

  async function start(): Promise<void> {
    if (disabled) return
    setError(null)
    setErrorDetail(null)
    if (recordingRef.current) clear()
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setError(
        'Microphone access needs a secure page. Open the app over HTTPS or on localhost, then try again — or upload a recording.',
      )
      return
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError(
        'This browser cannot record audio here. Use a current Chrome, Edge, Firefox or Safari over HTTPS, or upload a recording.',
      )
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const choice = pickRecorderMime()
      const recorder = choice
        ? new MediaRecorder(stream, { mimeType: choice })
        : new MediaRecorder(stream)
      recorderRef.current = recorder
      chunksRef.current = []
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data)
      }
      recorder.onstop = () => {
        void finish(recorder.mimeType || choice || 'audio/webm')
      }
      startedAtRef.current = Date.now()
      setElapsed(0)
      setPhase('recording')
      recorder.start()
      timerRef.current = window.setInterval(() => {
        const seconds = Math.floor((Date.now() - startedAtRef.current) / 1000)
        setElapsed(seconds)
        if (seconds >= MAX_SPEECH_SECONDS) stop()
      }, 250)
    } catch (problem) {
      releaseRecorder()
      setError(microphoneErrorMessage(problem))
      setErrorDetail(await microphoneFailureDetails(problem))
    }
  }

  function stop(): void {
    if (recorderRef.current?.state === 'recording') {
      setPhase('processing')
      recorderRef.current.stop()
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }

  async function finish(recorderMime: string): Promise<void> {
    const mimeType = normalizeMime(recorderMime)
    const blob = new Blob(chunksRef.current, { type: recorderMime })
    chunksRef.current = []
    if (!mimeType) {
      setError('The recorder produced an audio format Gemini cannot read. Try another browser.')
      setPhase('idle')
      return
    }
    if (blob.size * (4 / 3) > MAX_SPEECH_AUDIO_CHARS) {
      setError('That recording is too long. Keep it under five minutes.')
      setPhase('idle')
      return
    }
    const durationSeconds = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000))
    try {
      const data = await blobToBase64(blob)
      const next: LocalRecording = {
        mimeType,
        data,
        durationSeconds,
        url: URL.createObjectURL(blob),
      }
      if (recordingRef.current) URL.revokeObjectURL(recordingRef.current.url)
      onChangeRef.current(next)
      setPhase('idle')
    } catch {
      setError('That recording could not be read. Try again.')
      setPhase('idle')
    }
  }

  async function upload(file: File | undefined): Promise<void> {
    if (!file || disabled) return
    setError(null)
    setErrorDetail(null)
    const mimeType = normalizeMime(file.type || mimeFromName(file.name))
    if (!mimeType) {
      setError('Choose a WebM, Ogg, MP4, M4A, MP3 or WAV recording.')
      return
    }
    if (file.size * (4 / 3) > MAX_SPEECH_AUDIO_CHARS) {
      setError('That file is too large. Keep it under five minutes.')
      return
    }
    setPhase('processing')
    try {
      const data = await blobToBase64(file)
      if (recordingRef.current) URL.revokeObjectURL(recordingRef.current.url)
      const next: LocalRecording = {
        mimeType,
        data,
        url: URL.createObjectURL(file),
      }
      onChangeRef.current(next)
      setPhase('idle')
    } catch {
      setPhase('idle')
      setError('That recording could not be read. Try another file.')
    }
  }

  return (
    <div className="rounded-control border border-border bg-surface-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-semibold">
          <Microphone size={18} weight="bold" />
          Recording
        </p>
        {phase === 'recording' && (
          <p
            className="flex items-center gap-2 font-mono text-base font-bold text-danger"
            role="timer"
          >
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-danger" aria-hidden="true" />
            {formatClock(elapsed)} / {formatClock(MAX_SPEECH_SECONDS)}
          </p>
        )}
      </div>

      {policyBlocked && (
        <div className="mt-3 rounded-control border border-danger/40 bg-surface-2 p-3 text-sm">
          <p className="font-semibold text-danger">
            {embedded
              ? 'This page is embedded in an app that blocks the microphone.'
              : 'This tab is still using an old microphone policy.'}
          </p>
          <p className="mt-1 text-muted">
            {embedded
              ? 'Open the app in a browser tab to record — or upload a recording below.'
              : 'Reload the page to pick up the current policy, then try again.'}
          </p>
          {!embedded && (
            <button
              type="button"
              className="btn btn-outline mt-2"
              onClick={() => window.location.reload()}
            >
              Reload page
            </button>
          )}
        </div>
      )}

      {phase === 'recording' ? (
        <button type="button" className="btn btn-danger mt-3 w-full" onClick={stop}>
          <Stop size={16} weight="fill" />
          Stop recording
        </button>
      ) : recording ? (
        <div className="mt-3 space-y-2">
          <audio controls src={recording.url} className="w-full" aria-label="Your recording" />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-outline"
              disabled={disabled || phase === 'processing'}
              onClick={() => void start()}
            >
              <Microphone size={16} weight="bold" />
              Record again
            </button>
            <button type="button" className="btn btn-ghost" disabled={disabled} onClick={clear}>
              <Trash size={16} />
              Remove
            </button>
          </div>
          {recording.durationSeconds ? (
            <p className="text-sm text-muted">{formatClock(recording.durationSeconds)} recorded.</p>
          ) : null}
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-outline mt-3 w-full"
          disabled={disabled || phase === 'processing'}
          onClick={() => void start()}
        >
          {phase === 'processing' ? <Spinner size={16} /> : <Microphone size={16} weight="bold" />}
          {phase === 'processing' ? 'Preparing…' : label}
        </button>
      )}

      <p className="mt-2 text-sm text-muted">
        Up to five minutes. The recording is sent to Gemini once for feedback and is not stored.
      </p>

      {!recording && phase !== 'recording' && (
        <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-accent">
          <UploadSimple size={16} weight="bold" />
          Or upload a recording
          <input
            type="file"
            accept="audio/webm,audio/ogg,audio/mp4,audio/m4a,audio/mpeg,audio/wav,audio/*"
            className="sr-only"
            disabled={disabled}
            onChange={(event) => {
              void upload(event.target.files?.[0])
              event.target.value = ''
            }}
          />
        </label>
      )}

      {error && (
        <div className="mt-2 space-y-2">
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
          <details className="text-sm text-muted">
            <summary className="cursor-pointer font-semibold text-text">
              Microphone still blocked?
            </summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>
                Open this page over HTTPS or on localhost; browsers disable recording on plain HTTP.
              </li>
              <li>
                Click the lock or microphone icon in the address bar, set Microphone to Allow, then
                reload the page.
              </li>
              <li>Close other apps or tabs that are using the microphone, then try again.</li>
              <li>
                If no microphone appears, check the input device in your system sound settings.
              </li>
              {isAndroidBrowser() && (
                <li>
                  Allow Microphone for Chrome itself in Android Settings → Apps → Chrome →
                  Permissions, then reload the page.
                </li>
              )}
            </ol>
            {errorDetail && (
              <p className="mt-2 break-words font-mono text-xs leading-relaxed">{errorDetail}</p>
            )}
          </details>
        </div>
      )}
    </div>
  )
}

const RECORDER_MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/ogg;codecs=opus',
  'audio/webm',
  'audio/mp4',
] as const

function pickRecorderMime(): string | null {
  if (typeof MediaRecorder.isTypeSupported !== 'function') return null
  return RECORDER_MIME_CANDIDATES.find((mime) => MediaRecorder.isTypeSupported(mime)) ?? null
}

/** `audio/webm;codecs=opus` → `audio/webm`; null when Gemini cannot read it. */
function normalizeMime(type: string): SpeechAudioMimeType | null {
  const base = type.split(';')[0]?.trim().toLowerCase() ?? ''
  switch (base) {
    case 'audio/webm':
      return 'audio/webm'
    case 'audio/ogg':
    case 'application/ogg':
      return 'audio/ogg'
    case 'audio/mp4':
      return 'audio/mp4'
    case 'audio/m4a':
    case 'audio/x-m4a':
      return 'audio/m4a'
    case 'audio/mp3':
    case 'audio/mpeg':
      return 'audio/mpeg'
    case 'audio/wav':
    case 'audio/wave':
    case 'audio/x-wav':
      return 'audio/wav'
    default:
      return null
  }
}

/** Android grants the mic to the Chrome app first, then to the site. */
function isAndroidBrowser(): boolean {
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
}

/**
 * Everything a blocked learner (or a bug report) needs to tell the layers
 * apart: the concrete DOMException, the site-permission verdict, whether the
 * loaded document's Permissions-Policy allows the mic, and where it ran.
 */
export async function microphoneFailureDetails(problem: unknown): Promise<string> {
  const name =
    typeof problem === 'object' && problem !== null && 'name' in problem
      ? String((problem as { name?: unknown }).name)
      : 'unknown'
  const message =
    typeof problem === 'object' && problem !== null && 'message' in problem
      ? String((problem as { message?: unknown }).message)
      : ''

  let permission = 'unavailable'
  try {
    permission =
      typeof navigator !== 'undefined'
        ? (await navigator.permissions.query({ name: 'microphone' as PermissionName })).state
        : 'unavailable'
  } catch {
    // Safari and older browsers do not expose the microphone permission name.
  }

  let policy = 'unavailable'
  const featurePolicy =
    typeof document !== 'undefined'
      ? (document as Document & { featurePolicy?: { allowsFeature(feature: string): boolean } })
          .featurePolicy
      : undefined
  try {
    policy = featurePolicy ? String(featurePolicy.allowsFeature('microphone')) : 'unavailable'
  } catch {
    // Deprecated API; keep the line usable when it is missing.
  }

  const embedded =
    typeof window !== 'undefined' && typeof window.top !== 'undefined'
      ? window.self !== window.top
      : false
  return [
    `error: ${name}${message ? ` — ${message}` : ''}`,
    `site permission: ${permission}`,
    `page policy: ${policy}`,
    `secure context: ${typeof window !== 'undefined' ? window.isSecureContext : 'unavailable'}`,
    `embedded: ${embedded}`,
    `origin: ${typeof location !== 'undefined' ? location.origin : 'unavailable'}`,
  ].join(' · ')
}

/** Turn a getUserMedia failure into an instruction the learner can act on. */
export function microphoneErrorMessage(problem: unknown): string {
  const name =
    typeof problem === 'object' && problem !== null && 'name' in problem
      ? String((problem as { name?: unknown }).name)
      : ''
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return isAndroidBrowser()
        ? 'Microphone access is blocked. In Chrome, allow the microphone for this site; on Android, also allow Microphone for Chrome itself in Settings → Apps → Chrome → Permissions, then reload the page and try again — or upload a recording.'
        : 'Microphone access is blocked. Click the lock or microphone icon in the address bar, set Microphone to Allow, then try again. If the page is embedded in another app or your browser manages permissions centrally, allow the microphone there too — or upload a recording.'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'No microphone was found. Connect a microphone or headset, then try again — or upload a recording.'
    case 'NotReadableError':
    case 'TrackStartError':
      return 'The microphone is busy in another app or tab. Close the other recording app, then try again — or upload a recording.'
    case 'SecurityError':
      return 'The browser blocked microphone access for security reasons. Open the app over HTTPS or on localhost and allow the microphone — or upload a recording.'
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return 'No microphone matched the browser’s audio settings. Choose another input device in your system sound settings, then try again — or upload a recording.'
    case 'AbortError':
      return 'The microphone stopped before recording started. Try again — or upload a recording.'
    default:
      return 'The microphone could not start. Check this site’s microphone permission in the browser, then try again — or upload a recording.'
  }
}

function mimeFromName(name: string): string {
  const extension = name.slice(name.lastIndexOf('.') + 1).toLowerCase()
  switch (extension) {
    case 'webm':
      return 'audio/webm'
    case 'ogg':
    case 'oga':
      return 'audio/ogg'
    case 'mp4':
      return 'audio/mp4'
    case 'm4a':
      return 'audio/m4a'
    case 'mp3':
      return 'audio/mpeg'
    case 'wav':
      return 'audio/wav'
    default:
      return ''
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('read_failed'))
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const comma = result.indexOf(',')
      if (comma < 0) {
        reject(new Error('read_failed'))
        return
      }
      resolve(result.slice(comma + 1))
    }
    reader.readAsDataURL(blob)
  })
}

function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}
