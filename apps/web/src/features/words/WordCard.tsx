import type { MouseEvent } from 'react'
import { Checks, PencilSimple, Star } from '@phosphor-icons/react'
import type { StoredWord } from '@wortschatz/shared'
import { articleClass } from '../../lib/article'
import { MeaningsList, storedMeanings } from './MeaningsList'
import { WordCardMenu, type WordCardAction } from './WordCardMenu'
import { WordBadge, WordLemma, WordLevelBadge, WordMeta } from './WordHead'

interface WordCardProps {
  word: StoredWord
  showPersian: boolean
  selectMode: boolean
  selected: boolean
  /** Inside a section, so "remove from this section" is a real action. */
  inSection: boolean
  /** Inside a category, so move leaves the viewed category. */
  inCategory?: boolean
  onToggleSelect: (id: string) => void
  onAction: (action: WordCardAction, word: StoredWord) => void
  onSetMain: (word: StoredWord, index: number) => void
}

/** Card chrome never navigates: every shortcut is a button or a menu item. */
export function WordCard({
  word,
  showPersian,
  selectMode,
  selected,
  inSection,
  inCategory,
  onToggleSelect,
  onAction,
  onSetMain,
}: WordCardProps) {
  const article = word.type === 'noun' ? word.details.article : null

  function handleClick(event: MouseEvent<HTMLLIElement>): void {
    if (!selectMode) return
    const target = event.target as HTMLElement
    if (target.closest('button, a, input, select, textarea, label, [role="menu"]')) return
    onToggleSelect(word.id)
  }

  return (
    <li
      data-selectable
      data-highlight-key={`word:${word.id}`}
      className={[
        'card min-w-0 space-y-2 transition-colors sm:space-y-3',
        articleClass(article, 'rule'),
        selectMode ? 'cursor-pointer' : '',
        selected ? 'border-accent bg-accent-soft/40' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={handleClick}
    >
      <div className="min-w-0 space-y-1.5">
        <div className="flex min-w-0 items-center gap-2">
          {selectMode && (
            <button
              type="button"
              role="checkbox"
              aria-checked={selected}
              aria-label={`Select ${word.lemma}`}
              onClick={() => onToggleSelect(word.id)}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] border text-accent-strong"
              style={
                selected
                  ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)' }
                  : undefined
              }
            >
              {selected && <Checks size={14} weight="bold" className="text-on-accent" />}
            </button>
          )}

          <div className="flex min-w-0 shrink-0 items-center gap-1.5">
            <WordBadge type={word.type} article={article} />
            {word.cefrLevel && <WordLevelBadge level={word.cefrLevel} />}
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              className="icon-btn h-9 w-9"
              aria-pressed={word.isImportant}
              aria-label={word.isImportant ? `Unstar ${word.lemma}` : `Star ${word.lemma}`}
              onClick={() => onAction('star', word)}
            >
              <Star
                size={20}
                weight={word.isImportant ? 'fill' : 'regular'}
                className={word.isImportant ? 'text-star' : 'text-muted'}
              />
            </button>
            <button
              type="button"
              aria-label={`Edit ${word.lemma}`}
              className="btn btn-ghost h-9 min-h-9 gap-1.5 px-2 text-sm"
              onClick={() => onAction('edit', word)}
            >
              <PencilSimple size={18} weight="bold" />
              <span className="hidden min-[480px]:inline">Edit</span>
            </button>
            <WordCardMenu word={word} inSection={inSection} inCategory={inCategory} onAction={onAction} />
          </div>
        </div>

        <WordLemma lemma={word.lemma} article={article} />
      </div>

      <WordMeta word={word} />

      <div className="min-w-0">
        <MeaningsList
          meanings={storedMeanings(word)}
          showPersian={showPersian}
          lemma={word.lemma}
          onSetMain={(index) => onSetMain(word, index)}
        />
      </div>
    </li>
  )
}
