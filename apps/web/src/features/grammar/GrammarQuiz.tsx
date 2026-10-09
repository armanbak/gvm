import { useState } from 'react'
import { CheckCircle, XCircle } from '@phosphor-icons/react'
import type { AiGrammarQuiz } from '@wortschatz/shared'
import { isChoiceCorrect, isGapFillCorrect, normalizeAnswer } from './grammarUtils'

interface GrammarQuizProps {
  quiz: AiGrammarQuiz[]
}

/**
 * The interactive test: single-choice answers check at once, gap-fills
 * compare case-insensitively. Each question reveals its one-sentence German
 * rule after checking; the score counts at the end with a retry button.
 */
export function GrammarQuiz({ quiz }: GrammarQuizProps) {
  const [choices, setChoices] = useState<Record<number, number | null>>({})
  const [fills, setFills] = useState<Record<number, string>>({})
  const [checked, setChecked] = useState<Record<number, boolean>>({})

  if (quiz.length === 0) return null

  const checkedCount = quiz.filter((_, i) => checked[i]).length
  const correctCount = quiz.filter((question, i) => {
    if (!checked[i]) return false
    return question.kind === 'single-choice'
      ? isChoiceCorrect(question, choices[i] ?? -1)
      : isGapFillCorrect(question, fills[i] ?? '')
  }).length
  const finished = checkedCount === quiz.length

  function reset(): void {
    setChoices({})
    setFills({})
    setChecked({})
  }

  return (
    <section className="card" aria-label="Test dich">
      <h2 className="text-lg font-bold">Test dich</h2>
      <p className="mt-1 text-base text-muted">
        {finished
          ? `${correctCount} von ${quiz.length} richtig — gut gemacht!`
          : 'Beantworte jede Frage, dann siehst du die Regel.'}
      </p>

      <ol className="mt-3 space-y-4">
        {quiz.map((question, index) => {
          const done = checked[index] === true
          const correct =
            question.kind === 'single-choice'
              ? isChoiceCorrect(question, choices[index] ?? -1)
              : isGapFillCorrect(question, fills[index] ?? '')
          return (
            <li key={index} className="rounded-control border border-border p-3">
              <p className="font-semibold">
                <span className="mr-2 text-muted">{index + 1}.</span>
                {question.question}
              </p>

              {question.kind === 'single-choice' ? (
                <div className="mt-2 grid gap-1.5" role="radiogroup" aria-label={`Frage ${index + 1}`}>
                  {question.options.map((option, optionIndex) => {
                    const selected = choices[index] === optionIndex
                    const isAnswer = question.answerIndex === optionIndex
                    return (
                      <button
                        key={optionIndex}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={done}
                        onClick={() =>
                          setChoices((prev) => ({ ...prev, [index]: optionIndex }))
                        }
                        className={[
                          'rounded-control border px-3 py-2 text-left text-base transition-colors',
                          done && isAnswer
                            ? 'border-success-strong bg-success-soft font-semibold'
                            : done && selected
                              ? 'border-danger bg-danger-soft'
                              : selected
                                ? 'border-accent bg-accent-soft'
                                : 'border-border hover:border-muted',
                        ].join(' ')}
                      >
                        {option}
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="mt-2">
                  <label
                    className="muted-label mb-1.5 block"
                    htmlFor={`grammar-gap-${index}`}
                  >
                    Deine Antwort
                  </label>
                  <input
                    id={`grammar-gap-${index}`}
                    className="field"
                    value={fills[index] ?? ''}
                    disabled={done}
                    autoComplete="off"
                    placeholder="…"
                    onChange={(event) =>
                      setFills((prev) => ({ ...prev, [index]: event.target.value }))
                    }
                  />
                  {done && !correct && (
                    <p className="mt-1 text-base">
                      Richtig wäre: <span className="font-semibold">{question.answer}</span>
                    </p>
                  )}
                </div>
              )}

              <div className="mt-2 flex items-center gap-2">
                {!done ? (
                  <button
                    type="button"
                    className="btn btn-outline px-3 py-1 text-sm"
                    disabled={
                      question.kind === 'single-choice'
                        ? choices[index] === undefined || choices[index] === null
                        : normalizeAnswer(fills[index] ?? '').length === 0
                    }
                    onClick={() => setChecked((prev) => ({ ...prev, [index]: true }))}
                  >
                    Prüfen
                  </button>
                ) : (
                  <p
                    role="status"
                    className={`flex items-center gap-1.5 text-base font-semibold ${correct ? 'text-success-strong' : 'text-danger'}`}
                  >
                    {correct ? (
                      <>
                        <CheckCircle size={18} weight="fill" /> Richtig!
                      </>
                    ) : (
                      <>
                        <XCircle size={18} weight="fill" /> Noch einmal lesen.
                      </>
                    )}
                  </p>
                )}
              </div>

              {done && (
                <p className="mt-1 text-base text-muted">{question.explanation}</p>
              )}
            </li>
          )
        })}
      </ol>

      {finished && (
        <button type="button" className="btn btn-outline mt-3 w-full" onClick={reset}>
          Nochmal üben
        </button>
      )}
    </section>
  )
}
