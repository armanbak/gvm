import { Link, useLocation } from 'react-router-dom'
import type { Category, Section } from '@wortschatz/shared'

interface ScopeRailProps {
  categories: Category[]
  sections: Section[]
  activeCategoryId?: string
  activeSectionId?: string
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
}: ScopeRailProps) {
  const { search } = useLocation()
  /** Switching scope keeps the filters — they are independent of where you look. */
  const to = (path: string) => ({ pathname: path, search })
  const categorySections = sections.filter((section) => section.categoryId === activeCategoryId)

  return (
    <nav aria-label="Categories" className="space-y-2">
      <ul className="no-scrollbar flex gap-2 overflow-x-auto pb-1 [scroll-snap-type:x_proximity]">
        <li className="shrink-0 [scroll-snap-align:start]">
          <Link to={to('/library')} className={chipClass(!activeCategoryId)}>
            All words
          </Link>
        </li>
        {categories.map((category) => (
          <li key={category.id} className="shrink-0 [scroll-snap-align:start]">
            <Link
              to={to(`/library/category/${category.id}`)}
              className={chipClass(category.id === activeCategoryId)}
            >
              <span
                data-cat={category.color}
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: 'var(--cat)' }}
              />
              {category.name}
            </Link>
          </li>
        ))}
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
          <li className="shrink-0 [scroll-snap-align:start]">
            <Link
              to={to(`/library/category/${activeCategoryId}`)}
              className={chipClass(!activeSectionId)}
            >
              Whole category
            </Link>
          </li>
          {categorySections.map((section) => (
            <li key={section.id} className="shrink-0 [scroll-snap-align:start]">
              <Link
                to={to(`/library/section/${section.id}`)}
                className={chipClass(section.id === activeSectionId)}
              >
                {section.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </nav>
  )
}
