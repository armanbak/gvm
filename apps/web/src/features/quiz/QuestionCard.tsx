import { CheckCircle, XCircle } from '@phosphor-icons/react'
import type { ArticleQuestion, VerbPrepQuestion } from '@wortschatz/shared'

export type QuizQuestion = ArticleQuestion | VerbPrepQuestion

interface QuestionCardProps {
  question: QuizQuestion
  picked: string | null
  onPick: (option: string) => void
}

/** One question with its options; once answered, the right one is marked. */
export function QuestionCard({ question, picked, onPick }: QuestionCardProps) {
  const answered = picked !== null
  const prompt =
    question.kind === 'article'
      ? `Which article belongs to “${question.lemma}”?`
      : question.sentence

  return (
    <section className="card" aria-labelledby="quiz-question">
      <p className="muted-label">
        {question.kind === 'article' ? 'Article' : 'Verb + preposition'}
      </p>
      <p id="quiz-question" className="mt-2 text-xl font-semibold">
        {prompt}
      </p>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {question.options.map((option) => {
          const isCorrect = option === question.correct
          const isPicked = option === picked
          const state = !answered
            ? 'border-border bg-surface hover:border-muted'
            : isCorrect
              ? 'border-success bg-success-soft'
              : isPicked
                ? 'border-danger bg-danger-soft'
                : 'border-border bg-surface opacity-60'
          return (
            <button
              key={option}
              type="button"
              disabled={answered}
              aria-pressed={isPicked}
              onClick={() => onPick(option)}
              className={`flex items-center justify-between gap-2 rounded-control border px-4 py-3 text-left text-md font-semibold transition-colors ${state}`}
            >
              {question.kind === 'article' ? <span className={option}>{option}</span> : option}
              {answered && isCorrect && <CheckCircle size={18} className="text-success" />}
              {answered && isPicked && !isCorrect && <XCircle size={18} className="text-danger" />}
            </button>
          )
        })}
      </div>

      {answered && (
        <p
          className={`mt-4 text-md font-semibold ${picked === question.correct ? 'text-success' : 'text-danger'}`}
        >
          {picked === question.correct
            ? 'Correct.'
            : `Not quite — the answer is ${question.correct}.`}
        </p>
      )}
    </section>
  )
}
