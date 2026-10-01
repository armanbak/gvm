import { useEffect, useRef, useState } from 'react'
import { Funnel, MagnifyingGlass, X } from '@phosphor-icons/react'
import type { SortOrder } from '@wortschatz/shared'
import { SegmentedControl } from '../../components/ui/SegmentedControl'

interface FilterBarProps {
  q: string
  sort: SortOrder
  activeFilters: number
  onSearch: (q: string) => void
  onSort: (sort: SortOrder) => void
  onOpenFilters: () => void
}

const SORT_OPTIONS = [
  { value: 'newest' as const, label: 'Newest' },
  { value: 'az' as const, label: 'A–Z' },
  { value: 'important' as const, label: 'Starred' },
]

/** Search, sort and the filter entry point. Kept above the list so both stay reachable. */
export function FilterBar({
  q,
  sort,
  activeFilters,
  onSearch,
  onSort,
  onOpenFilters,
}: FilterBarProps) {
  const [draft, setDraft] = useState(q)
  const inputRef = useRef<HTMLInputElement>(null)

  function clear(): void {
    setDraft('')
    inputRef.current?.focus()
  }

  useEffect(() => setDraft(q), [q])

  useEffect(() => {
    if (draft === q) return
    const timer = setTimeout(() => onSearch(draft), 250)
    return () => clearTimeout(timer)
  }, [draft, q, onSearch])

  return (
    <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
      <div className="relative w-full min-w-0 md:min-w-[180px] md:flex-1">
        <MagnifyingGlass
          size={18}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
        />
        <input
          ref={inputRef}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          className="field pl-9 pr-12"
          placeholder="Search words, Persian, examples"
          aria-label="Search words"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') clear()
          }}
        />
        {draft && (
          <button
            type="button"
            className="icon-btn absolute right-0 top-1/2 h-11 w-11 -translate-y-1/2"
            aria-label="Clear search"
            onClick={clear}
          >
            <X size={16} />
          </button>
        )}
      </div>

      <div className="flex w-full items-center gap-2 md:w-auto md:shrink-0">
        <select
          className="field min-w-0 flex-1 md:hidden"
          aria-label="Sort words"
          value={sort}
          onChange={(event) => onSort(event.target.value as SortOrder)}
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        <div className="hidden shrink-0 md:block">
          <SegmentedControl
            options={SORT_OPTIONS}
            value={sort}
            onChange={onSort}
            label="Sort words"
            name="library-sort"
          />
        </div>

        <button
          type="button"
          className="btn btn-outline shrink-0"
          onClick={onOpenFilters}
          aria-haspopup="dialog"
        >
          <Funnel size={18} />
          Filters
          {activeFilters > 0 && (
            <span className="chip bg-accent-soft px-2 text-accent-strong">{activeFilters}</span>
          )}
        </button>
      </div>
    </div>
  )
}
