import { useState } from 'react'
import { BookmarkSimple, Eye, EyeSlash } from '@phosphor-icons/react'
import type { AiWord, StoredWord } from '@wortschatz/shared'

/** One meaning in the shape every screen renders, whichever schema it came from. */
export interface MeaningView {
  isMain: boolean
  persian: string
  persianNote: string | null
  germanExplanation: string
  preposition: string | null
  prepositionCase: 'akkusativ' | 'dativ' | null
  similarWords: { word: string; differenceFa: string }[]
  examples: { de: string }[]
}

/** A stored word, or an AI answer about to become one. */
export function storedMeanings(word: StoredWord): MeaningView[] {
  return word.meanings.map((meaning) => ({
    ...meaning,
    similarWords: meaning.similarWords ?? [],
    examples: meaning.examples.map((example) => ({ de: example.german })),
  }))
}

export function aiMeanings(word: AiWord): MeaningView[] {
  return word.meanings.map((meaning) => ({
    ...meaning,
    similarWords: meaning.similarWords ?? [],
    examples: meaning.examples.map((example) => ({ de: example.de })),
  }))
}

/** "auf + Akk." — short enough for a chip, long enough to read. */
export function prepLabel(preposition: string, prepCase: 'akkusativ' | 'dativ' | null): string {
  return `${preposition} + ${prepCase === 'dativ' ? 'Dat.' : 'Akk.'}`
}

const BADGE =
  'inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[11px] font-bold uppercase leading-none'

interface MeaningItemProps {
  meaning: MeaningView
  index: number
  total: number
  showPersian: boolean
  lemma: string
  onSetMain?: (index: number) => void
}

/**
 * One meaning: German explanation always visible, Persian hidden entirely when
 * the reader turned it off until the single eye reveals the whole meaning
 * (persian + note together).
 */
function MeaningItem({ meaning, index, total, showPersian, lemma, onSetMain }: MeaningItemProps) {
  const [revealed, setRevealed] = useState(false)
  const persianVisible = showPersian || revealed
  return (
    <li className="min-w-0 rounded-control border border-border bg-surface-2 p-3 md:p-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className={`${BADGE} bg-accent-soft text-accent-strong`}>{index + 1}</span>
        {meaning.isMain && total > 1 && (
          <span className="chip bg-surface text-accent-strong">Main</span>
        )}
        {meaning.preposition && (
          <span className="chip border border-border bg-surface text-muted">
            {prepLabel(meaning.preposition, meaning.prepositionCase)}
          </span>
        )}
        {onSetMain && (
          <button
            type="button"
            className="icon-btn -my-1 ml-auto h-7 w-7"
            aria-label={`Use meaning ${index + 1} as the main meaning of ${lemma}`}
            aria-pressed={meaning.isMain}
            onClick={() => onSetMain(index)}
          >
            <BookmarkSimple
              size={16}
              weight={meaning.isMain ? 'fill' : 'regular'}
              className={meaning.isMain ? 'text-star' : 'text-muted'}
            />
          </button>
        )}
      </div>

      <div className="mt-2 space-y-2">
        <p className="text-[15px] leading-[1.6]">{meaning.germanExplanation}</p>
        <div className="flex min-w-0 items-start gap-2">
          <div className="min-w-0 flex-1">
            {persianVisible ? (
              <>
                <p dir="rtl" lang="fa" className="fa text-right">
                  {meaning.persian}
                </p>
                {meaning.persianNote && (
                  <p
                    dir="rtl"
                    lang="fa"
                    className="fa mt-0.5 text-right text-[13px] leading-[1.6] font-normal text-muted"
                  >
                    {meaning.persianNote}
                  </p>
                )}
              </>
            ) : (
              <p className="text-right text-sm text-muted italic">Persian hidden</p>
            )}
          </div>
          {!showPersian && (
            <button
              type="button"
              className="icon-btn -my-1 h-7 w-7 shrink-0"
              aria-label={revealed ? 'Hide the Persian text' : 'Show the Persian text'}
              aria-pressed={revealed}
              onClick={() => setRevealed((value) => !value)}
            >
              {revealed ? <EyeSlash size={16} /> : <Eye size={16} />}
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 rounded-control border border-border bg-surface px-3 py-2.5">
        <div className="flex items-center gap-2">
          <p className="muted-label">Examples</p>
          <span className={`${BADGE} bg-surface-2 text-muted`}>{meaning.examples.length}</span>
        </div>
        <ul className="mt-1 divide-y divide-border">
          {meaning.examples.map((example, exampleIndex) => (
            <li
              key={`${index}-${exampleIndex}`}
              className="min-w-0 py-2 first:pt-1.5 last:pb-0"
            >
              <p className="text-[15px] leading-[1.6]">{example.de}</p>
            </li>
          ))}
        </ul>
      </div>

      {meaning.similarWords.length > 0 && (
        <div className="mt-3 rounded-control border border-border bg-surface px-3 py-2.5">
          <div className="flex items-center gap-2">
            <p className="muted-label">Don’t confuse with</p>
            <span className={`${BADGE} bg-surface-2 text-muted`}>
              {meaning.similarWords.length}
            </span>
          </div>
          <ul className="mt-1 divide-y divide-border">
            {meaning.similarWords.map((similar, similarIndex) => (
              <li
                key={`${index}-similar-${similarIndex}`}
                className="min-w-0 py-2 first:pt-1.5 last:pb-0"
              >
                <p className="text-[15px] leading-[1.6] font-semibold">{similar.word}</p>
                {persianVisible ? (
                  <p
                    dir="rtl"
                    lang="fa"
                    className="fa mt-0.5 text-right text-[13px] leading-[1.6] font-normal text-muted"
                  >
                    {similar.differenceFa}
                  </p>
                ) : (
                  <p className="text-right text-sm text-muted italic">Persian hidden</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  )
}

interface MeaningsListProps {
  meanings: MeaningView[]
  showPersian: boolean
  lemma: string
  /** Omitted where the meanings cannot be re-persisted (an AI answer). */
  onSetMain?: (index: number) => void
}

/** Every meaning, every example — the one place that renders them. */
export function MeaningsList({ meanings, showPersian, lemma, onSetMain }: MeaningsListProps) {
  return (
    <ul className="min-w-0 space-y-3">
      {meanings.map((meaning, index) => (
        <MeaningItem
          key={`${lemma}-${index}`}
          meaning={meaning}
          index={index}
          total={meanings.length}
          showPersian={showPersian}
          lemma={lemma}
          onSetMain={onSetMain}
        />
      ))}
    </ul>
  )
}
