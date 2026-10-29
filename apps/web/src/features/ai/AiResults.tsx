import { useState } from 'react'
import { CaretDown, CaretRight, WarningCircle, X } from '@phosphor-icons/react'
import { WORD_TYPE_LABELS, type AiWord } from '@wortschatz/shared'
import { articleClass, displayLemma } from '../../lib/article'
import { aiMeanings, MeaningsList } from '../words/MeaningsList'
import { contextMeaningFor } from './contextMeaning'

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
  /** The source sentence when it is per-card (queue rows) or shared (dialog). */
  contextFor?: (word: AiWord, index: number) => string | null
}

/** One generated entry, with its general meanings foldable once context is shown. */
function ResultBody({ word, sentence }: { word: AiWord; sentence: string }) {
  const contextMeaning = contextMeaningFor(word)
  const [generalOpen, setGeneralOpen] = useState(true)

  return (
    <>
      <p className="flex flex-wrap items-baseline gap-2">
        {word.type === 'noun' && word.details.article && (
          <span className={`font-semibold ${articleClass(word.details.article)}`}>
            {word.details.article}
          </span>
        )}
        <span className="text-lg font-bold">{displayLemma(word.lemma, word.type)}</span>
        <span className="chip border border-border text-xs">{WORD_TYPE_LABELS[word.type]}</span>
        {word.cefrLevel && <span className="muted-label">{word.cefrLevel}</span>}
      </p>
      {contextMeaning && (
        <div className="mt-2 rounded-control border border-accent/30 bg-accent-soft/50 px-2.5 py-2">
          <p className="muted-label">In this sentence</p>
          {sentence && <p className="mt-0.5 text-sm italic text-muted">“{sentence}”</p>}
          <p dir="rtl" lang="fa" className="fa mt-1 text-right font-semibold">
            {contextMeaning}
          </p>
          {word.contextNote && (
            <p dir="rtl" lang="fa" className="fa mt-0.5 text-right text-sm text-muted">
              {word.contextNote}
            </p>
          )}
        </div>
      )}
      <div className="mt-2 min-w-0">
        {contextMeaning && (
          <button
            type="button"
            className="flex items-center gap-1"
            aria-expanded={generalOpen}
            aria-label={`${generalOpen ? 'Hide' : 'Show'} general meanings of ${word.lemma}`}
            onClick={(event) => {
              event.stopPropagation()
              setGeneralOpen((open) => !open)
            }}
          >
            {generalOpen ? <CaretDown size={14} /> : <CaretRight size={14} />}
            <span className="muted-label">General meanings</span>
          </button>
        )}
        {(!contextMeaning || generalOpen) && (
          <MeaningsList
            meanings={aiMeanings(word)}
            showPersian
            lemma={displayLemma(word.lemma, word.type)}
          />
        )}
      </div>
      {word.needsReview && word.reviewNote && (
        <p className="mt-2 flex items-start gap-2 rounded-control bg-amber-500/10 px-2 py-1.5 text-sm text-amber-700 dark:text-amber-400">
          <WarningCircle size={16} className="mt-0.5 shrink-0" />
          {word.reviewNote}
        </p>
      )}
    </>
  )
}

/** One generated entry: what it is, what it means, and anything to double-check. */
export function AiResults({
  words,
  selectable,
  selected,
  onSelect,
  onRemove,
  removeLabel,
  contextFor,
}: AiResultsProps) {
  return (
    <ul className="mt-4 space-y-3" role={selectable ? 'radiogroup' : 'list'} data-selectable>
      {words.map((word, index) => {
        const sentence = contextFor?.(word, index)?.trim() ?? ''
        const card = <ResultBody word={word} sentence={sentence} />

        if (!selectable) {
          return (
            <li key={`${word.lemma}-${index}`} className="card">
              {onRemove && (
                <div className="mb-1 flex justify-end">
                  <button
                    type="button"
                    className="icon-btn h-9 w-9"
                    aria-label={
                      removeLabel ? removeLabel(word, index) : `Discard meaning for ${word.lemma}`
                    }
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
