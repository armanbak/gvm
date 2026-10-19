import { AnimatePresence, motion } from 'framer-motion'
import { ArrowsCounterClockwise, Star } from '@phosphor-icons/react'
import { WORD_TYPE_LABELS, type StoredWord } from '@wortschatz/shared'
import { articleClass } from '../../lib/article'
import { MeaningsList, storedMeanings } from '../words/MeaningsList'

interface FlashCardProps {
  word: StoredWord
  flipped: boolean
  showPersian: boolean
  onFlip: () => void
  onToggleStar: () => void
}

const FACE = 'card flex min-h-[280px] w-full flex-col md:min-h-[360px]'

/** Front and back of one practice card; the front turns it over. */
export function FlashCard({ word, flipped, showPersian, onFlip, onToggleStar }: FlashCardProps) {
  const article = word.type === 'noun' ? word.details.article : null

  return (
    <div className="relative min-h-[280px] md:min-h-[360px]">
      <AnimatePresence mode="wait" initial={false}>
        {flipped ? (
          <motion.div
            key="back"
            initial={{ opacity: 0, rotateY: -12 }}
            animate={{ opacity: 1, rotateY: 0 }}
            exit={{ opacity: 0, rotateY: 12 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className={`${FACE} cursor-pointer text-left`}
            data-selectable
            data-highlight-key={`flash:${word.id}:back`}
            onClick={(event) => {
              if (!window.getSelection()?.isCollapsed) return
              const target = event.target as HTMLElement
              if (target.closest('button, a, input, select, textarea, label')) return
              onFlip()
            }}
          >
            <p className="muted-label">
              {word.lemma} · {WORD_TYPE_LABELS[word.type]}
            </p>
            <div className="mt-3 min-w-0">
              <MeaningsList
                meanings={storedMeanings(word)}
                showPersian={showPersian}
                lemma={word.lemma}
              />
            </div>
            <button
              type="button"
              aria-label="Hide the answer"
              className="muted-label mt-auto flex items-center gap-2 self-start pt-4 hover:text-text"
              onClick={onFlip}
            >
              <ArrowsCounterClockwise size={14} />
              Tap to hide
            </button>
          </motion.div>
        ) : (
          <motion.button
            key="front"
            type="button"
            initial={{ opacity: 0, rotateY: 12 }}
            animate={{ opacity: 1, rotateY: 0 }}
            exit={{ opacity: 0, rotateY: -12 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            onClick={() => {
              if (!window.getSelection()?.isCollapsed) return
              onFlip()
            }}
            aria-label="Show the answer"
            className={`${FACE} relative justify-center text-left focus:outline-none focus:ring-2 focus:ring-accent`}
          >
            <span
              role="button"
              tabIndex={0}
              aria-label={word.isImportant ? 'Unstar this word' : 'Star this word'}
              aria-pressed={word.isImportant}
              onClick={(event) => {
                event.stopPropagation()
                onToggleStar()
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  event.stopPropagation()
                  onToggleStar()
                }
              }}
              className="icon-btn absolute right-3 top-3 h-10 w-10 shrink-0"
            >
              <Star
                size={20}
                weight={word.isImportant ? 'fill' : 'regular'}
                className={word.isImportant ? 'text-star' : ''}
              />
            </span>

            <div
              className="mx-auto max-w-full px-10 text-center"
              data-selectable
              data-highlight-key={`flash:${word.id}:front`}
            >
              <p className="flex flex-wrap items-baseline justify-center gap-2">
                {article && (
                  <span className={`text-2xl font-bold ${articleClass(article)}`}>{article}</span>
                )}
                <span
                  className={`text-3xl font-bold tracking-tight break-words ${articleClass(article)}`}
                >
                  {word.lemma}
                </span>
              </p>
              <p className="muted-label mt-2">
                {WORD_TYPE_LABELS[word.type]}
                {word.cefrLevel ? ` · ${word.cefrLevel}` : ''}
                {word.type === 'verb'
                  ? ` · ${word.details.isSeparable ? 'separable' : 'inseparable'}`
                  : ''}
              </p>
            </div>

            <p className="muted-label absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2">
              <ArrowsCounterClockwise size={14} />
              Tap to reveal the meaning
            </p>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  )
}
