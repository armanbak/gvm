import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowCounterClockwise, CheckCircle, ClipboardText } from '@phosphor-icons/react'
import type { AiReviewInvalid, AiReviewResponse } from '@wortschatz/shared'
import { copyText } from '../import/copyText'
import { Toast } from '../../components/ui/Toast'

interface ReviewResultProps {
  review: AiReviewResponse
  invalid: AiReviewInvalid[]
  onReset: () => void
}

const CATEGORY_LABELS: Record<string, string> = {
  grammar: 'Grammatik',
  vocabulary: 'Wortschatz',
  spelling: 'Rechtschreibung',
  style: 'Stil',
  idiom: 'Redewendung',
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
 * The examiner's verdict: an animated grade ring, the corrected text, and one
 * staggered card per mistake — each quoting the original, the fix, and the
 * German rule behind it.
 */
export function ReviewResult({ review, invalid, onReset }: ReviewResultProps) {
  const reduceMotion = useReducedMotion() ?? false
  const [toast, setToast] = useState<string | null>(null)

  const radius = 52
  const circumference = 2 * Math.PI * radius
  const fraction = Math.min(100, Math.max(0, review.grade.score)) / 100

  return (
    <motion.div
      initial="hidden"
      animate="show"
      variants={{
        hidden: {},
        show: { transition: { staggerChildren: reduceMotion ? 0 : 0.07 } },
      }}
      className="space-y-3"
      aria-label="Review result"
    >
      <motion.section
        variants={{
          hidden: { opacity: 0, y: reduceMotion ? 0 : 16 },
          show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 260, damping: 24 } },
        }}
        className="card flex flex-wrap items-center gap-5"
        aria-label="Grade"
      >
        <div className="relative h-28 w-28 shrink-0" role="img" aria-label={`Score ${review.grade.score} von 100, Note ${review.grade.examGrade}`}>
          <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
            <circle cx="60" cy="60" r={radius} fill="none" strokeWidth="10" className="stroke-border" />
            <motion.circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              strokeWidth="10"
              strokeLinecap="round"
              stroke="currentColor"
              className={bandFor(review.grade.score)}
              initial={false}
              animate={{ strokeDashoffset: circumference * (1 - fraction) }}
              transition={
                reduceMotion
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 90, damping: 22 }
              }
              strokeDasharray={circumference}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl font-bold">{review.grade.score}</span>
            <span className="muted-label">/ 100</span>
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-bold">Note {review.grade.examGrade}</span>
            {review.grade.cefr && <span className="chip bg-accent-soft text-accent-strong">{review.grade.cefr}</span>}
          </p>
          <p className="mt-1 text-base">{review.grade.verdict}</p>
          <p className="mt-1 text-base text-muted">{review.summary}</p>
        </div>
      </motion.section>

      {review.sections.length > 0 && (
        <motion.ul
          variants={{
            hidden: { opacity: 0, y: reduceMotion ? 0 : 16 },
            show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 260, damping: 24 } },
          }}
          className="flex flex-wrap gap-1.5"
          aria-label="Areas to work on"
        >
          {review.sections.map((section, index) => (
            <li
              key={`${section.kind}-${index}`}
              className="chip border border-border"
              title={section.comment}
            >
              {CATEGORY_LABELS[section.kind] ?? section.kind}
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
        aria-label="Corrected text"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="muted-label">Korrigierter Text</h2>
          <button
            type="button"
            className="btn btn-ghost px-3 py-1 text-sm"
            onClick={() => {
              void copyText(review.correctedText).then((ok) =>
                setToast(ok ? 'Corrected text copied.' : 'Copy failed — select the text by hand.'),
              )
            }}
          >
            <ClipboardText size={16} weight="bold" />
            Copy
          </button>
        </div>
        <p className="mt-2 whitespace-pre-wrap text-md leading-relaxed">{review.correctedText}</p>
      </motion.section>

      {review.issues.length > 0 && (
        <motion.ul
          variants={{
            hidden: {},
            show: { transition: { staggerChildren: reduceMotion ? 0 : 0.05 } },
          }}
          className="space-y-2"
          aria-label={`${review.issues.length} mistakes found`}
        >
          {review.issues.map((issue, index) => (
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
                <span className={['chip', SEVERITY_STYLES[issue.severity] ?? ''].join(' ')}>
                  {CATEGORY_LABELS[issue.category] ?? issue.category}
                </span>
                <span className={['chip', SEVERITY_STYLES[issue.severity] ?? ''].join(' ')}>
                  {issue.severity === 'minor' ? 'Kleinigkeit' : issue.severity === 'medium' ? 'Fehler' : 'Schwerer Fehler'}
                </span>
              </p>
              <p className="mt-2 text-base">
                <span className="text-danger line-through decoration-danger/60">{issue.original}</span>
                {' → '}
                <span className="font-semibold text-success-strong">{issue.suggestion}</span>
              </p>
              <p className="mt-1 text-base text-muted">{issue.explanation}</p>
            </motion.li>
          ))}
        </motion.ul>
      )}

      {review.issues.length === 0 && (
        <motion.div
          variants={{
            hidden: { opacity: 0, y: reduceMotion ? 0 : 16 },
            show: { opacity: 1, y: 0 },
          }}
          className="card flex items-center gap-3"
          role="status"
        >
          <CheckCircle size={24} weight="fill" className="shrink-0 text-success" />
          <p className="text-md font-semibold">Fehlerfrei — sehr gut gemacht!</p>
        </motion.div>
      )}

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
        Check another text
      </button>
      <Toast message={toast} onExpire={() => setToast(null)} />
    </motion.div>
  )
}
