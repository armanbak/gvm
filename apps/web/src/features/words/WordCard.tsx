import { Link, useLocation } from 'react-router-dom'
import { CheckCircle, Checks, Circle, Star } from '@phosphor-icons/react'
import type { Article, StoredWord } from '@wortschatz/shared'

/** Literal class names so the Tailwind scanner keeps the three article colours. */
const ARTICLE_CLASS: Record<Article, string> = {
  der: 'text-der',
  die: 'text-die',
  das: 'text-das',
}

interface WordCardProps {
  word: StoredWord
  showPersian: boolean
  selectMode: boolean
  selected: boolean
  onToggleSelect: (id: string) => void
  onToggleImportant: (word: StoredWord) => void
  onToggleKnown: (word: StoredWord) => void
}

function mainMeaning(word: StoredWord): string {
  return word.meanings.find((meaning) => meaning.isMain)?.persian ?? word.meanings[0]?.persian ?? ''
}

function germanLine(word: StoredWord): string {
  const main = word.meanings.find((meaning) => meaning.isMain) ?? word.meanings[0]
  if (!main) return ''
  const example = main.examples[0]?.german ?? ''
  return main.germanExplanation || example
}

/** One row of the Library list: identity on the left, quick actions on the right. */
export function WordCard({
  word,
  showPersian,
  selectMode,
  selected,
  onToggleSelect,
  onToggleImportant,
  onToggleKnown,
}: WordCardProps) {
  const article = word.type === 'noun' ? word.details.article : null
  const known = word.knownStatus === 'known'
  const { pathname, search } = useLocation()
  const to = { pathname: `/words/${word.id}`, state: { from: `${pathname}${search}` } }

  const body = (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 className="truncate text-lg font-semibold">{word.lemma}</h3>
        <span className="chip bg-surface-2 text-muted">{word.type}</span>
        {word.cefrLevel && <span className="chip bg-surface-2 text-muted">{word.cefrLevel}</span>}
        {word.meanings.length > 1 && (
          <span className="chip bg-surface-2 text-muted">{word.meanings.length} meanings</span>
        )}
      </div>

      {showPersian && mainMeaning(word) && <p className="fa mt-1 truncate">{mainMeaning(word)}</p>}
      {germanLine(word) && (
        <p className="mt-0.5 line-clamp-2 text-base text-muted">{germanLine(word)}</p>
      )}
    </div>
  )

  return (
    <li
      className={[
        'card flex items-start gap-3 p-3 transition-colors md:p-4',
        selected ? 'border-accent bg-accent-soft/40' : '',
      ].join(' ')}
    >
      {selectMode ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={selected}
          aria-label={`Select ${word.lemma}`}
          onClick={() => onToggleSelect(word.id)}
          className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] border text-accent-strong"
          style={
            selected
              ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)' }
              : undefined
          }
        >
          {selected && <Checks size={14} weight="bold" className="text-on-accent" />}
        </button>
      ) : article ? (
        <span
          className={`mt-0.5 shrink-0 text-md font-semibold ${ARTICLE_CLASS[article]}`}
          aria-label={`Article ${article}`}
        >
          {article}
        </span>
      ) : null}

      {selectMode ? (
        <button
          type="button"
          className="flex min-w-0 flex-1 items-start gap-3 text-left"
          aria-label={`Select ${word.lemma}`}
          onClick={() => onToggleSelect(word.id)}
        >
          {body}
        </button>
      ) : (
        <Link to={to}>{body}</Link>
      )}

      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          className="icon-btn"
          aria-pressed={known}
          aria-label={
            known ? `Mark ${word.lemma} as still learning` : `Mark ${word.lemma} as known`
          }
          onClick={() => onToggleKnown(word)}
        >
          {known ? (
            <CheckCircle size={20} weight="fill" className="text-success" />
          ) : (
            <Circle size={20} className="text-muted" />
          )}
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-pressed={word.isImportant}
          aria-label={word.isImportant ? `Unstar ${word.lemma}` : `Star ${word.lemma}`}
          onClick={() => onToggleImportant(word)}
        >
          <Star
            size={20}
            weight={word.isImportant ? 'fill' : 'regular'}
            className={word.isImportant ? 'text-star' : 'text-muted'}
          />
        </button>
      </div>
    </li>
  )
}
