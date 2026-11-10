import { useEffect, useState } from 'react'
import { CheckCircle, Eye, Lightbulb, XCircle } from '@phosphor-icons/react'
import type { AiExamPack } from '@wortschatz/shared'
import { moduleLabel, isExamAnswerCorrect } from './examUtils'

interface ExamQuestionsProps {
  pack: AiExamPack
  /** Shows the save footer; omitted for a read-only saved pack. */
  onSave?: () => void
  saving?: boolean
  saved?: boolean
  readOnly?: boolean
}

/**
 * Practice questions with per-question reveal: a wrong try is feedback, not a
 * locked gate, and the explanation is always one tap away.
 */
export function ExamQuestions({ pack, onSave, saving, saved, readOnly }: ExamQuestionsProps) {
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [revealed, setRevealed] = useState<Record<number, boolean>>({})

  // A new pack replaces the old questions in place. Without this, answers and
  // reveals from the previous theme would mark the new questions as answered.
  useEffect(() => {
    setAnswers({})
    setRevealed({})
  }, [pack])

  function answer(index: number, value: string): void {
    setAnswers((current) => ({ ...current, [index]: value }))
  }

  function reveal(index: number): void {
    setRevealed((current) => ({ ...current, [index]: true }))
  }

  function checkDisabled(index: number, kind: string): boolean {
    return kind !== 'short-answer' && !(answers[index] ?? '').trim()
  }

  return (
    <div className="space-y-3">
      <div className="card">
        <p className="muted-label">
          {pack.provider === 'goethe' ? 'Goethe-Institut' : 'ÖSD'} · {pack.level} · Übungsmaterial
        </p>
        <h3 className="mt-1 text-lg font-bold">{pack.theme}</h3>
        <p className="mt-1 text-sm text-muted">{pack.intro}</p>
        <p className="mt-2 rounded-control border border-border bg-surface-2 p-2 text-xs text-muted">
          Diese Fragen sind KI-generierte Übung, keine offiziellen Prüfungsfragen.
        </p>
      </div>

      <ol className="space-y-3">
        {pack.questions.map((question, index) => {
          const given = answers[index] ?? ''
          const isRevealed = revealed[index] === true
          const correct =
            question.kind === 'short-answer'
              ? null
              : isExamAnswerCorrect(question.answer, given)
          return (
            <li key={index} className="card">
              <div className="mb-2 flex flex-wrap items-center gap-1">
                <span className="chip bg-accent-soft text-accent-strong">
                  {moduleLabel(question.module)}
                </span>
                <span className="chip border border-border text-muted">
                  {question.kind === 'single-choice'
                    ? 'Multiple Choice'
                    : question.kind === 'gap-fill'
                      ? 'Lücke'
                      : 'Freie Antwort'}
                </span>
                <span className="muted-label ml-auto">Frage {index + 1}</span>
              </div>

              <p className="whitespace-pre-wrap text-md font-semibold">{question.question}</p>

              {question.kind === 'single-choice' && (
                <div className="mt-3 space-y-1.5">
                  {question.options.map((option, optionIndex) => {
                    const chosen = given === option
                    const isCorrectOption = optionIndex === question.answerIndex
                    const tone = isRevealed
                      ? isCorrectOption
                        ? 'border-success bg-success-soft'
                        : chosen
                          ? 'border-danger bg-danger-soft'
                          : 'border-border'
                      : chosen
                        ? 'border-accent-strong bg-accent-soft'
                        : 'border-border hover:border-muted'
                    return (
                      <button
                        key={optionIndex}
                        type="button"
                        disabled={readOnly || isRevealed}
                        className={`flex w-full items-start gap-2 rounded-control border p-2 text-left text-sm ${tone}`}
                        onClick={() => answer(index, option)}
                      >
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-xs font-bold">
                          {String.fromCharCode(65 + optionIndex)}
                        </span>
                        {option}
                      </button>
                    )
                  })}
                </div>
              )}

              {question.kind === 'gap-fill' && (
                <input
                  className="field mt-3"
                  value={given}
                  disabled={readOnly || isRevealed}
                  placeholder="Antwort eintippen …"
                  onChange={(event) => answer(index, event.target.value)}
                />
              )}

              {question.kind === 'short-answer' && (
                <textarea
                  className="field mt-3 min-h-[90px] text-sm"
                  value={given}
                  disabled={readOnly}
                  placeholder="Deine Antwort …"
                  onChange={(event) => answer(index, event.target.value)}
                />
              )}

              {!readOnly && !isRevealed && (
                <button
                  type="button"
                  className="btn btn-outline mt-3 w-full"
                  disabled={checkDisabled(index, question.kind)}
                  onClick={() => reveal(index)}
                >
                  <Eye size={16} /> Antwort zeigen
                </button>
              )}

              {isRevealed && (
                <div className="mt-3 space-y-2 border-t border-border pt-2">
                  {correct !== null && (
                    <p
                      className={`flex items-center gap-1.5 text-sm font-semibold ${
                        correct ? 'text-success' : 'text-danger'
                      }`}
                    >
                      {correct ? <CheckCircle size={16} weight="fill" /> : <XCircle size={16} weight="fill" />}
                      {correct ? 'Richtig' : 'Noch nicht richtig'}
                    </p>
                  )}
                  <p className="text-sm">
                    <span className="muted-label mr-1">Lösung</span> {question.answer}
                  </p>
                  {question.modelAnswer && (
                    <p className="whitespace-pre-wrap text-sm">
                      <span className="muted-label mr-1">Beispiel</span> {question.modelAnswer}
                    </p>
                  )}
                  <p className="text-sm text-muted">{question.explanation}</p>
                  {question.tip && (
                    <p className="flex gap-1.5 text-sm text-muted">
                      <Lightbulb size={16} className="mt-0.5 shrink-0" />
                      {question.tip}
                    </p>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>

      {onSave && (
        <div className="card">
          <button
            type="button"
            className="btn btn-primary w-full"
            disabled={saving || saved}
            onClick={onSave}
          >
            {saved ? 'Fragenset gespeichert' : saving ? 'Wird gespeichert …' : 'Fragenset speichern'}
          </button>
        </div>
      )}
    </div>
  )
}
