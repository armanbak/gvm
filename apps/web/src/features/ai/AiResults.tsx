import { WarningCircle } from '@phosphor-icons/react'
import { WORD_TYPE_LABELS, type AiWord } from '@wortschatz/shared'

interface AiResultsProps {
  words: AiWord[]
  /** Entry mode lets the user pick one result; batch mode just lists them. */
  selectable: boolean
  selected: number
  onSelect: (index: number) => void
}

/** One generated entry: what it is, what it means, and anything to double-check. */
export function AiResults({ words, selectable, selected, onSelect }: AiResultsProps) {
  return (
    <ul className="mt-4 space-y-3" role={selectable ? 'radiogroup' : 'list'}>
      {words.map((word, index) => {
        const main = word.meanings.find((m) => m.isMain) ?? word.meanings[0]
        const card = (
          <>
            <p className="flex flex-wrap items-baseline gap-2">
              {word.type === 'noun' && word.details.article && (
                <span className={`font-semibold ${word.details.article}`}>
                  {word.details.article}
                </span>
              )}
              <span className="text-lg font-bold">{word.lemma}</span>
              <span className="chip border border-border text-xs">
                {WORD_TYPE_LABELS[word.type]}
              </span>
              {word.cefrLevel && <span className="muted-label">{word.cefrLevel}</span>}
            </p>
            <p className="fa mt-1 text-md">{main?.persian}</p>
            <p className="mt-1 text-base text-muted">{main?.germanExplanation}</p>
            {word.needsReview && word.reviewNote && (
              <p className="mt-2 flex items-start gap-2 rounded-control bg-amber-500/10 px-2 py-1.5 text-sm text-amber-700 dark:text-amber-400">
                <WarningCircle size={16} className="mt-0.5 shrink-0" />
                {word.reviewNote}
              </p>
            )}
          </>
        )

        if (!selectable) {
          return (
            <li key={`${word.lemma}-${index}`} className="card">
              {card}
            </li>
          )
        }

        const active = index === selected
        return (
          <li key={`${word.lemma}-${index}`}>
            <button
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onSelect(index)}
              className={[
                'w-full rounded-card border p-4 text-left transition-colors',
                active
                  ? 'border-accent bg-accent-soft'
                  : 'border-border bg-surface hover:border-muted',
              ].join(' ')}
            >
              {card}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
