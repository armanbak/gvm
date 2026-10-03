import { BookOpen, Funnel } from '@phosphor-icons/react'
import type { StoredWord } from '@wortschatz/shared'
import { EmptyState } from '../../components/ui/EmptyState'
import { Spinner } from '../../components/ui/Spinner'
import { WordCard } from './WordCard'
import type { WordCardAction } from './WordCardMenu'

interface WordListProps {
  words: StoredWord[]
  isLoading: boolean
  isFetchingMore: boolean
  error: unknown
  hasMore: boolean
  showPersian: boolean
  filtered: boolean
  selectMode: boolean
  selectedIds: ReadonlySet<string>
  /** Whether the list is scoped to one section, so "remove" applies. */
  inSection: boolean
  /** Whether the list is scoped to one category, so move leaves that category. */
  inCategory?: boolean
  onLoadMore: () => void
  onRetry: () => void
  onClearFilters: () => void
  onToggleSelect: (id: string) => void
  onAction: (action: WordCardAction, word: StoredWord) => void
  onSetMain: (word: StoredWord, index: number) => void
}

function Skeleton() {
  return (
    <li className="card animate-pulse p-4" aria-hidden="true">
      <div className="h-5 w-40 rounded bg-surface-2" />
      <div className="mt-3 h-4 w-2/3 rounded bg-surface-2" />
      <div className="mt-2 h-4 w-1/3 rounded bg-surface-2" />
    </li>
  )
}

/** The scrollable results area: skeletons, empty states, cards and the pager. */
export function WordList(props: WordListProps) {
  const { words, isLoading, isFetchingMore, error, hasMore, filtered, onRetry, onClearFilters } =
    props

  if (isLoading) {
    return (
      <ul className="space-y-2" aria-busy="true">
        <Skeleton />
        <Skeleton />
        <Skeleton />
      </ul>
    )
  }

  if (error) {
    return (
      <div className="card flex flex-col items-center gap-3 py-10 text-center">
        <p className="text-md font-semibold">Could not load your words.</p>
        <button type="button" className="btn btn-outline" onClick={onRetry}>
          Try again
        </button>
      </div>
    )
  }

  if (words.length === 0) {
    return filtered ? (
      <EmptyState icon={Funnel} title="No words match these filters">
        <button type="button" className="btn btn-outline mt-2" onClick={onClearFilters}>
          Clear filters
        </button>
      </EmptyState>
    ) : (
      <EmptyState icon={BookOpen} title="Nothing here yet">
        Words you add with the AI show up in this list. Use the + button to add your first one.
      </EmptyState>
    )
  }

  return (
    <>
      <ul className="space-y-2">
        {words.map((word) => (
          <WordCard
            key={word.id}
            word={word}
            showPersian={props.showPersian}
            selectMode={props.selectMode}
            selected={props.selectedIds.has(word.id)}
            inSection={props.inSection}
            inCategory={props.inCategory}
            onToggleSelect={props.onToggleSelect}
            onAction={props.onAction}
            onSetMain={props.onSetMain}
          />
        ))}
      </ul>

      <div className="mt-4 flex justify-center">
        {hasMore ? (
          <button
            type="button"
            className="btn btn-outline"
            onClick={props.onLoadMore}
            disabled={isFetchingMore}
          >
            {isFetchingMore ? <Spinner size={18} /> : null}
            {isFetchingMore ? 'Loading…' : 'Load more'}
          </button>
        ) : (
          <p className="text-base text-muted">
            {words.length} {words.length === 1 ? 'word' : 'words'}
          </p>
        )}
      </div>
    </>
  )
}
