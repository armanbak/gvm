import { useEffect, useId, useRef, useState } from 'react'
import { MagnifyingGlass, X } from '@phosphor-icons/react'
import { useLazyGetYoutubeSuggestionsQuery } from '../../api/apiSlice'

interface WatchSearchBarProps {
  value: string
  onChange: (value: string) => void
  onSubmit: (value: string) => void
  placeholder?: string
}

/**
 * YouTube-style search with debounced autocomplete. Suggestions come from the
 * worker (Google's public suggest endpoint), so the browser never talks to
 * Google directly and the input stays useful even when the network is slow.
 */
export function WatchSearchBar({
  value,
  onChange,
  onSubmit,
  placeholder = 'Search YouTube in German…',
}: WatchSearchBarProps) {
  const [focused, setFocused] = useState(false)
  const [open, setOpen] = useState(false)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [active, setActive] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const [fetchSuggestions] = useLazyGetYoutubeSuggestionsQuery()
  const listId = useId()

  useEffect(() => {
    const term = value.trim()
    if (!focused || term.length < 2) {
      setSuggestions([])
      setActive(-1)
      return
    }
    let cancelled = false
    const timer = window.setTimeout(() => {
      void fetchSuggestions(term)
        .unwrap()
        .then((data) => {
          if (cancelled) return
          setSuggestions(data.suggestions.slice(0, 8))
          setActive(-1)
          setOpen(true)
        })
        .catch(() => {
          if (!cancelled) setSuggestions([])
        })
    }, 220)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [focused, value, fetchSuggestions])

  function submit(term = value): void {
    const next = term.trim()
    if (!next) {
      inputRef.current?.focus()
      return
    }
    onChange(next)
    onSubmit(next)
    setOpen(false)
    setFocused(false)
    setSuggestions([])
    inputRef.current?.blur()
  }

  function choose(suggestion: string): void {
    onChange(suggestion)
    submit(suggestion)
  }

  const showList = focused && open && value.trim().length >= 2 && suggestions.length > 0

  return (
    <form
      role="search"
      className="relative min-w-0 flex-1"
      onFocus={() => {
        setFocused(true)
        if (value.trim().length >= 2) setOpen(true)
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocused(false)
          setOpen(false)
        }
      }}
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <div className="flex h-11 items-center rounded-full border border-border bg-surface-2 pl-3.5 pr-1.5 transition focus-within:border-accent focus-within:bg-surface focus-within:ring-2 focus-within:ring-accent/20">
        <MagnifyingGlass
          size={18}
          weight="bold"
          className="pointer-events-none shrink-0 text-muted"
        />
        <input
          ref={inputRef}
          type="search"
          aria-label="Search YouTube"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={showList ? listId : undefined}
          aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
          value={value}
          placeholder={placeholder}
          onChange={(event) => {
            onChange(event.target.value)
            setSuggestions([])
            setOpen(true)
            setActive(-1)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setOpen(false)
              setActive(-1)
              return
            }
            if (!showList) return
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setActive((current) => (current + 1) % suggestions.length)
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setActive((current) => (current <= 0 ? suggestions.length - 1 : current - 1))
            } else if (event.key === 'Enter' && active >= 0) {
              event.preventDefault()
              const suggestion = suggestions[active]
              if (suggestion) choose(suggestion)
            }
          }}
          className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-sm outline-none placeholder:text-muted"
        />
        {value && (
          <button
            type="button"
            aria-label="Clear search"
            className="icon-btn h-8 w-8 shrink-0"
            onClick={() => {
              onChange('')
              setSuggestions([])
              setActive(-1)
              inputRef.current?.focus()
            }}
          >
            <X size={15} weight="bold" />
          </button>
        )}
        <button
          type="submit"
          className="shrink-0 rounded-full bg-text px-3.5 py-1.5 text-xs font-bold text-bg transition hover:opacity-90"
        >
          Search
        </button>
      </div>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Search suggestions"
          className="absolute left-0 right-0 top-[calc(100%+8px)] z-40 overflow-hidden rounded-2xl border border-border bg-surface py-1.5 shadow-2xl shadow-black/10"
        >
          {suggestions.map((suggestion, index) => (
            <li
              key={suggestion}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              className={[
                'flex cursor-pointer items-center gap-3 px-3.5 py-2.5 text-sm transition-colors',
                index === active ? 'bg-surface-2 text-text' : 'text-text/85',
              ].join(' ')}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(suggestion)}
            >
              <MagnifyingGlass size={16} weight="bold" className="shrink-0 text-muted" />
              <span className="truncate">{suggestion}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}
