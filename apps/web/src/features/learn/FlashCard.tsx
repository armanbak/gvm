import { AnimatePresence, motion } from 'framer-motion'
import { ArrowsCounterClockwise, Star } from '@phosphor-icons/react'
import { WORD_TYPE_LABELS, type StoredWord } from '@wortschatz/shared'

interface FlashCardProps {
  word: StoredWord
  flipped: boolean
  showPersian: boolean
  onFlip: () => void
  onToggleStar: () => void
}

function mainMeaning(word: StoredWord): StoredWord['meanings'][number] {
  return word.meanings.find((m) => m.isMain) ?? word.meanings[0]!
}

/** Front and back of one practice card; clicking it turns it over. */
export function FlashCard({ word, flipped, showPersian, onFlip, onToggleStar }: FlashCardProps) {
  const meaning = mainMeaning(word)
  const article = word.type === 'noun' ? word.details.article : null

  return (
    <div className="relative min-h-[340px]">
      <AnimatePresence mode="wait" initial={false}>
        <motion.button
          key={flipped ? 'back' : 'front'}
          type="button"
          initial={{ opacity: 0, rotateY: flipped ? -12 : 12 }}
          animate={{ opacity: 1, rotateY: 0 }}
          exit={{ opacity: 0, rotateY: flipped ? 12 : -12 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          onClick={onFlip}
          aria-label={flipped ? 'Hide the answer' : 'Show the answer'}
          className="card flex min-h-[340px] w-full flex-col text-left focus:outline-none focus:ring-2 focus:ring-accent"
        >
          {flipped ? (
            <>
              <p className="muted-label">
                {meaning.isMain ? 'Main meaning' : 'Meaning'} · {word.lemma}
              </p>
              <p className="fa mt-2 text-xl font-semibold">{meaning.persian}</p>
              {meaning.persianNote && (
                <p className="fa mt-2 text-base text-muted">{meaning.persianNote}</p>
              )}
              <p className="mt-3 text-md">{meaning.germanExplanation}</p>
              <ul className="mt-4 space-y-2 border-t border-border pt-4">
                {meaning.examples.map((example, index) => (
                  <li key={index}>
                    <p className="text-md">{example.german}</p>
                    {showPersian && <p className="fa text-base text-muted">{example.persian}</p>}
                  </li>
                ))}
              </ul>
              <p className="muted-label mt-auto flex items-center gap-2 pt-4">
                <ArrowsCounterClockwise size={14} />
                Tap to hide
              </p>
            </>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="flex flex-wrap items-baseline gap-2">
                    {article && <span className={`text-2xl font-bold ${article}`}>{article}</span>}
                    <span className="text-3xl font-bold tracking-tight">{word.lemma}</span>
                  </p>
                  <p className="muted-label mt-2">
                    {WORD_TYPE_LABELS[word.type]}
                    {word.cefrLevel ? ` · ${word.cefrLevel}` : ''}
                    {word.type === 'verb'
                      ? ` · ${word.details.isSeparable ? 'separable' : 'inseparable'}`
                      : ''}
                  </p>
                </div>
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
                  className="icon-btn h-10 w-10 shrink-0"
                >
                  <Star
                    size={20}
                    weight={word.isImportant ? 'fill' : 'regular'}
                    className={word.isImportant ? 'text-star' : ''}
                  />
                </span>
              </div>
              <p className="muted-label mt-auto flex items-center gap-2 pt-4">
                <ArrowsCounterClockwise size={14} />
                Tap to reveal the meaning
              </p>
            </>
          )}
        </motion.button>
      </AnimatePresence>
    </div>
  )
}
