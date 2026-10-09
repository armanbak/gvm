import { motion, useReducedMotion } from 'framer-motion'
import { CheckCircle, DownloadSimple } from '@phosphor-icons/react'
import { WORD_TYPE_LABELS, type AiWord } from '@wortschatz/shared'
import { articleClass, displayLemma } from '../../lib/article'
import { aiMeanings, MeaningsList } from '../words/MeaningsList'

interface LabResultCardProps {
  words: AiWord[]
  showPersian: boolean
  saving: boolean
  saved: boolean
  onSave: () => void
}

/** Derived entries with their meanings, plus one save button for the batch. */
export function LabResultCard({ words, showPersian, saving, saved, onSave }: LabResultCardProps) {
  const reduceMotion = useReducedMotion()
  return (
    <motion.section
      aria-label="Derived entries"
      initial={reduceMotion ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 24 }}
    >
      <ul className="space-y-3" data-selectable>
        {words.map((word, index) => (
          <li key={`${word.lemma}-${index}`} className="card">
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
              <MeaningsList meanings={aiMeanings(word)} showPersian={showPersian} lemma={displayLemma(word.lemma, word.type)} />
            </div>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="btn btn-primary mt-3 w-full"
        disabled={saving || saved}
        onClick={onSave}
      >
        {saved ? (
          <>
            <CheckCircle size={18} weight="fill" />
            Saved to your library
          </>
        ) : (
          <>
            <DownloadSimple size={18} weight="bold" />
            {saving ? 'Saving…' : `Save ${words.length} ${words.length === 1 ? 'word' : 'words'} to library`}
          </>
        )}
      </button>
    </motion.section>
  )
}
