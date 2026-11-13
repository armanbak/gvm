import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowCounterClockwise, ClipboardText, MicrophoneStage } from '@phosphor-icons/react'
import {
  SPEECH_CATEGORY_LABELS,
  type AiSpeechInvalid,
  type AiSpeechResponse,
} from '@wortschatz/shared'
import { Toast } from '../../components/ui/Toast'
import { copyText } from '../import/copyText'

interface SpeakingResultProps {
  speech: AiSpeechResponse
  invalid: AiSpeechInvalid[]
  onReset: () => void
}

const SEVERITY_STYLES: Record<string, string> = {
  minor: 'bg-surface-2 text-muted',
  medium: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  major: 'bg-danger-soft text-danger',
}

function bandFor(score: number): string {
  if (score >= 85) return 'text-success'
  if (score >= 60) return 'text-accent'
  if (score >= 40) return 'text-amber-500'
  return 'text-danger'
}

/**
 * The speaking examiner's verdict: grade, criteria chips, a faithful
 * transcript, concrete findings and the examiner's follow-up questions.
 */
export function SpeakingResult({ speech, invalid, onReset }: SpeakingResultProps) {
  const reduceMotion = useReducedMotion() ?? false
  const [toast, setToast] = useState<string | null>(null)

  const radius = 52
  const circumference = 2 * Math.PI * radius
  const fraction = Math.min(100, Math.max(0, speech.grade.score)) / 100

  return (
    <motion.div
      initial="hidden"
      animate="show"
      variants={{
        hidden: {},
        show: { transition: { staggerChildren: reduceMotion ? 0 : 0.07 } },
      }}
      className="space-y-3"
      aria-label="Speaking result"
    >
      <motion.section
        variants={{
          hidden: { opacity: 0, y: reduceMotion ? 0 : 16 },
          show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 260, damping: 24 } },
        }}
        className="card flex flex-wrap items-center gap-5"
        aria-label="Grade"
      >
        <div
          className="relative h-28 w-28 shrink-0"
          role="img"
          aria-label={`Score ${speech.grade.score} von 100, Note ${speech.grade.examGrade}`}
        >
          <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              strokeWidth="10"
              className="stroke-border"
            />
            <motion.circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              strokeWidth="10"
              strokeLinecap="round"
              stroke="currentColor"
              className={bandFor(speech.grade.score)}
              initial={false}
              animate={{ strokeDashoffset: circumference * (1 - fraction) }}
              transition={
                reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 90, damping: 22 }
              }
              strokeDasharray={circumference}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl font-bold">{speech.grade.score}</span>
            <span className="muted-label">/ 100</span>
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-bold">Note {speech.grade.examGrade}</span>
            {speech.grade.cefr && (
              <span className="chip bg-accent-soft text-accent-strong">{speech.grade.cefr}</span>
            )}
          </p>
          <p className="mt-1 text-base">{speech.grade.verdict}</p>
          <p className="mt-1 text-base text-muted">{speech.summary}</p>
        </div>
      </motion.section>

      {speech.sections.length > 0 && (
        <motion.ul
          variants={{
            hidden: { opacity: 0, y: reduceMotion ? 0 : 16 },
            show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 260, damping: 24 } },
          }}
          className="flex flex-wrap gap-1.5"
          aria-label="Areas to work on"
        >
          {speech.sections.map((section, index) => (
            <li
              key={`${section.kind}-${index}`}
              className="chip border border-border"
              title={section.comment}
            >
              {SPEECH_CATEGORY_LABELS[section.kind]}
              {section.cefr ? ` · ${section.cefr}` : ''}
            </li>
          ))}
        </motion.ul>
      )}

      <motion.section
        variants={{
          hidden: { opacity: 0, y: reduceMotion ? 0 : 16 },
          show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 260, damping: 24 } },
        }}
        className="card"
        aria-label="Transcript"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="muted-label">Transkript</h2>
          <button
            type="button"
            className="btn btn-ghost px-3 py-1 text-sm"
            onClick={() => {
              void copyText(speech.transcript).then((ok) =>
                setToast(ok ? 'Transcript copied.' : 'Copy failed — select the text by hand.'),
              )
            }}
          >
            <ClipboardText size={16} weight="bold" />
            Copy
          </button>
        </div>
        <p className="mt-2 whitespace-pre-wrap text-md leading-relaxed">{speech.transcript}</p>
      </motion.section>

      {speech.followUps.length > 0 && (
        <motion.section
          variants={{
            hidden: { opacity: 0, y: reduceMotion ? 0 : 16 },
            show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 260, damping: 24 } },
          }}
          className="card"
          aria-label="Follow-up questions"
        >
          <h2 className="muted-label">Fragen der Prüferin</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-base">
            {speech.followUps.map((question, index) => (
              <li key={index}>{question}</li>
            ))}
          </ol>
        </motion.section>
      )}

      {speech.issues.length > 0 && (
        <motion.ul
          variants={{
            hidden: {},
            show: { transition: { staggerChildren: reduceMotion ? 0 : 0.05 } },
          }}
          className="space-y-2"
          aria-label={`${speech.issues.length} findings`}
        >
          {speech.issues.map((issue, index) => (
            <motion.li
              key={`${issue.category}-${index}`}
              variants={{
                hidden: { opacity: 0, y: reduceMotion ? 0 : 12, scale: 0.98 },
                show: {
                  opacity: 1,
                  y: 0,
                  scale: 1,
                  transition: { type: 'spring', stiffness: 260, damping: 24 },
                },
              }}
              className="card"
            >
              <p className="flex flex-wrap items-center gap-2">
                <span className="chip bg-surface-2 text-muted">
                  {SPEECH_CATEGORY_LABELS[issue.category]}
                </span>
                <span className={['chip', SEVERITY_STYLES[issue.severity] ?? ''].join(' ')}>
                  {issue.severity === 'minor'
                    ? 'Kleinigkeit'
                    : issue.severity === 'medium'
                      ? 'Fehler'
                      : 'Schwerer Fehler'}
                </span>
              </p>
              <p className="mt-2 text-base">
                <span className="text-danger line-through decoration-danger/60">{issue.heard}</span>
                {' → '}
                <span className="font-semibold text-success-strong">{issue.suggestion}</span>
              </p>
              <p className="mt-1 text-base text-muted">{issue.explanation}</p>
            </motion.li>
          ))}
        </motion.ul>
      )}

      {speech.issues.length === 0 && (
        <motion.div
          variants={{
            hidden: { opacity: 0, y: reduceMotion ? 0 : 16 },
            show: { opacity: 1, y: 0 },
          }}
          className="card flex items-center gap-3"
          role="status"
        >
          <MicrophoneStage size={24} weight="fill" className="shrink-0 text-success" />
          <p className="text-md font-semibold">Keine Auffälligkeiten — sehr gut gemacht!</p>
        </motion.div>
      )}

      <p className="rounded-control border border-border bg-surface-2 p-3 text-sm text-muted">
        Dieses Feedback ist KI-Übungsmaterial, keine offizielle Prüfungsbewertung.
        Aussprachehinweise sind qualitativ und keine phonetischen Messwerte.
      </p>

      {invalid.length > 0 && (
        <details className="rounded-control border border-border bg-surface-2 p-3">
          <summary className="cursor-pointer text-base font-semibold">
            {invalid.length} {invalid.length === 1 ? 'finding' : 'findings'} could not be shown
          </summary>
          <ul className="mt-2 space-y-1.5">
            {invalid.map((entry, position) => (
              <li key={`${entry.index}-${position}`} className="text-base">
                Finding {entry.index + 1}
                {entry.category ? ` (${entry.category})` : ''}: {entry.message}
              </li>
            ))}
          </ul>
        </details>
      )}

      <button type="button" className="btn btn-outline w-full" onClick={onReset}>
        <ArrowCounterClockwise size={18} weight="bold" />
        Record another
      </button>
      <Toast message={toast} onExpire={() => setToast(null)} />
    </motion.div>
  )
}
