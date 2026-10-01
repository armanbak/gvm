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
  examples: { de: string; fa: string }[]
}

/** A stored word, or an AI answer about to become one. */
export function storedMeanings(word: StoredWord): MeaningView[] {
  return word.meanings.map((meaning) => ({
    ...meaning,
    examples: meaning.examples.map((example) => ({ de: example.german, fa: example.persian })),
  }))
}

export function aiMeanings(word: AiWord): MeaningView[] {
  return word.meanings.map((meaning) => ({
    ...meaning,
    examples: meaning.examples.map((example) => ({ de: example.de, fa: example.fa })),
  }))
}

/** "auf + Akk." — short enough for a chip, long enough to read. */
export function prepLabel(preposition: string, prepCase: 'akkusativ' | 'dativ' | null): string {
  return `${preposition} + ${prepCase === 'dativ' ? 'Dat.' : 'Akk.'}`
}

const BADGE =
  'inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[11px] font-bold uppercase leading-none'

function LangRow({ lang, children }: { lang: 'DE' | 'FA'; children: React.ReactNode }) {
  return (
    <div className="grid" style={{ gridTemplateColumns: '32px 1fr', columnGap: '10px' }}>
      <span
        className={`${BADGE} justify-center ${lang === 'DE' ? 'bg-accent-soft text-accent' : 'bg-das-soft text-das-strong'}`}
      >
        {lang}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

/**
 * Persian that may be hidden by the reader: blurred, with an eye that reveals
 * just this line. `dir` and `lang` keep shaping and punctuation correct while
 * `text-align: left` lines it up with the German beside it.
 */
function Persian({
  text,
  show,
  className = '',
}: {
  text: string
  show: boolean
  className?: string
}) {
  const [revealed, setRevealed] = useState(false)
  const hidden = !show && !revealed
  return (
    <div className="flex min-w-0 items-start gap-2">
      <p
        dir="rtl"
        lang="fa"
        className={`fa min-w-0 flex-1 text-left ${hidden ? 'select-none blur-[5px]' : ''} ${className}`}
      >
        {text}
      </p>
      {!show && (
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
    <ul className="min-w-0 space-y-0">
      {meanings.map((meaning, index) => (
        <li key={`${lemma}-${index}`} className="min-w-0 border-t border-border pt-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className={`${BADGE} bg-surface-2 text-muted`}>{index + 1}</span>
            {meaning.preposition && (
              <span className="chip bg-surface-2 text-muted">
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
            <LangRow lang="DE">
              <p className="text-[15px] leading-[1.6]">{meaning.germanExplanation}</p>
            </LangRow>
            <LangRow lang="FA">
              <Persian text={meaning.persian} show={showPersian} />
              {meaning.persianNote && (
                <div className="mt-0.5 text-muted">
                  <Persian
                    text={meaning.persianNote}
                    show={showPersian}
                    className="text-[13px] leading-[1.6] font-normal"
                  />
                </div>
              )}
            </LangRow>
          </div>

          <div className="mt-3">
            <p className="muted-label">Examples</p>
            <ul className="mt-1.5 space-y-2 border-l-2 border-accent pl-3">
              {meaning.examples.map((example, exampleIndex) => (
                <li key={`${index}-${exampleIndex}`} className="min-w-0 space-y-1.5">
                  <LangRow lang="DE">
                    <p className="text-[15px] leading-[1.6]">{example.de}</p>
                  </LangRow>
                  <LangRow lang="FA">
                    <Persian text={example.fa} show={showPersian} />
                  </LangRow>
                </li>
              ))}
            </ul>
          </div>
        </li>
      ))}
    </ul>
  )
}
