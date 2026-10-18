import { WarningCircle, X } from '@phosphor-icons/react'
import { WORD_TYPE_LABELS, type AiWord } from '@wortschatz/shared'
import { articleClass, displayLemma } from '../../lib/article'
import { aiMeanings, MeaningsList } from '../words/MeaningsList'

interface AiResultsProps {
  words: AiWord[]
  /** Entry mode lets the user pick one result; batch mode just lists them. */
  selectable: boolean
  selected: number
  onSelect: (index: number) => void
  /** When set, each card gets a dismiss button (e.g. clearing a fetched meaning). */
  onRemove?: (index: number) => void
  /** Accessible name factory for the dismiss button; defaults per lemma. */
  removeLabel?: (word: AiWord, index: number) => string
}

/** One generated entry: what it is, what it means, and anything to double-check. */
export function AiResults({ words, selectable, selected, onSelect, onRemove, removeLabel }: AiResultsProps) {
  return (
    <ul className="mt-4 space-y-3" role={selectable ? 'radiogroup' : 'list'} data-selectable>
      {words.map((word, index) => {
        const card = (
          <>
            <p className="flex flex-wrap items-baseline gap-2">
              {word.type === 'noun' && word.details.article && (
                <span className={`font-semibold ${articleClass(word.details.article)}`}>
                  {word.details.article}
                </span>
              )}
              <span className="text-lg font-bold">{displayLemma(word.lemma, word.type)}</span>
              <span className="chip border border-border text-xs">
                {WORD_TYPE_LABELS[word.type]}
              </span>
              {word.cefrLevel && <span className="muted-label">{word.cefrLevel}</span>}
            </p>
            <div className="mt-2 min-w-0">
              <MeaningsList meanings={aiMeanings(word)} showPersian lemma={displayLemma(word.lemma, word.type)} />
            </div>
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
              {onRemove && (
                <div className="mb-1 flex justify-end">
                  <button
                    type="button"
                    className="icon-btn h-9 w-9"
                    aria-label={removeLabel ? removeLabel(word, index) : `Discard meaning for ${word.lemma}`}
                    onClick={() => onRemove(index)}
                  >
                    <X size={18} />
                  </button>
                </div>
              )}
              {card}
            </li>
          )
        }

        // A radio cannot contain the buttons inside MeaningsList, so it is a
        // div that answers to the keyboard the way a radio does.
        const active = index === selected
        const pick = () => onSelect(index)
        return (
          <li key={`${word.lemma}-${index}`}>
            <div
              role="radio"
              aria-checked={active}
              tabIndex={0}
              onClick={pick}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  pick()
                }
              }}
              className={[
                'w-full cursor-pointer rounded-card border p-4 text-left transition-colors',
                active
                  ? 'border-accent bg-accent-soft'
                  : 'border-border bg-surface hover:border-muted',
              ].join(' ')}
            >
              {card}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
