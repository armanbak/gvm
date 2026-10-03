import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import type { Category, Section } from '@wortschatz/shared'
import type { ScopeSelection } from '../scope/scopeSlice'

interface ScopeRailProps {
  categories: Category[]
  sections: Section[]
  activeCategoryId?: string
  activeSectionId?: string
  /**
   * Button mode (Learn page): chips dispatch the global scope instead of
   * navigating to Library URLs. Unset keeps the Library links.
   */
  onSelectScope?: (scope: ScopeSelection) => void
  /** Fired by the All-words chip in links mode, so it can clear the global scope. */
  onSelectAll?: () => void
}

function chipClass(active: boolean): string {
  return [
    'chip no-select min-h-9 border px-3 text-sm transition-colors',
    active
      ? 'border-transparent bg-accent-soft text-accent-strong'
      : 'border-border bg-surface text-muted hover:text-text',
  ].join(' ')
}

/**
 * The category strip above the word list, plus the section strip that appears
 * once a category is open. Every chip is a real link so the scope is bookmarkable.
 */
export function ScopeRail({
  categories,
  sections,
  activeCategoryId,
  activeSectionId,
  onSelectScope,
  onSelectAll,
}: ScopeRailProps) {
  const { search } = useLocation()
  /** Switching scope keeps the filters — they are independent of where you look. */
  const to = (path: string) => ({ pathname: path, search })
  const categorySections = sections.filter((section) => section.categoryId === activeCategoryId)

  function chip(
    key: string,
    label: ReactNode,
    active: boolean,
    scope: ScopeSelection,
    path: string,
  ) {
    if (onSelectScope) {
      return (
        <li key={key} className="shrink-0 [scroll-snap-align:start]">
          <button
            type="button"
            aria-pressed={active}
            className={chipClass(active)}
            onClick={() => onSelectScope(scope)}
          >
            {label}
          </button>
        </li>
      )
    }
    return (
      <li key={key} className="shrink-0 [scroll-snap-align:start]">
        <Link to={to(path)} className={chipClass(active)}>
          {label}
        </Link>
      </li>
    )
  }

  const dot = (color: Category['color']) => (
    <span
      data-cat={color}
      aria-hidden="true"
      className="h-2.5 w-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: 'var(--cat)' }}
    />
  )

  return (
    <nav aria-label="Categories" className="space-y-2">
      <ul className="no-scrollbar flex gap-2 overflow-x-auto pb-1 [scroll-snap-type:x_proximity]">
        {onSelectScope ? (
          chip('all', 'All words', !activeCategoryId, { scope: 'all' }, '/library')
        ) : (
          <li className="shrink-0 [scroll-snap-align:start]">
            <Link to={to('/library')} className={chipClass(!activeCategoryId)} onClick={onSelectAll}>
              All words
            </Link>
          </li>
        )}
        {categories.map((category) =>
          chip(
            category.id,
            <>
              {dot(category.color)}
              {category.name}
            </>,
            category.id === activeCategoryId,
            { scope: 'category', id: category.id },
            `/library/category/${category.id}`,
          ),
        )}
        <li className="ml-auto shrink-0 [scroll-snap-align:start]">
          <Link
            to="/categories"
            className="chip no-select min-h-9 border border-dashed border-border px-3 text-sm text-muted transition-colors hover:text-text"
          >
            Manage
          </Link>
        </li>
      </ul>

      {activeCategoryId && categorySections.length > 0 && (
        <ul className="no-scrollbar flex gap-2 overflow-x-auto pb-1 [scroll-snap-type:x_proximity]">
          {chip(
            'whole',
            'Whole category',
            !activeSectionId,
            { scope: 'category', id: activeCategoryId },
            `/library/category/${activeCategoryId}`,
          )}
          {categorySections.map((section) =>
            chip(
              section.id,
              section.name,
              section.id === activeSectionId,
              { scope: 'section', id: section.id },
              `/library/section/${section.id}`,
            ),
          )}
        </ul>
      )}
    </nav>
  )
}
