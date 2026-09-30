import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  EMPTY_FILTERS,
  filterSearchParams,
  listQuerySchema,
  type FilterState,
  type ListQuery,
  type SortOrder,
} from '@wortschatz/shared'

export interface LibraryState {
  filters: FilterState
  sort: SortOrder
}

export type LibraryStatePatch = Partial<{
  filters: FilterState
  sort: SortOrder
}>

const DEFAULT_SORT: SortOrder = 'newest'

function toFilters(query: ListQuery): FilterState {
  return {
    type: query.type ?? 'all',
    article: query.article ?? 'all',
    known: query.known ?? 'all',
    importantOnly: query.important === '1',
    cefr: query.cefr ?? 'all',
    multiMeaningOnly: query.multi === '1',
    q: query.q ?? '',
  }
}

/** The URL is the source of truth, so a filtered Library view can be shared. */
export function parseLibraryState(params: URLSearchParams): LibraryState {
  const parsed = listQuerySchema.safeParse(Object.fromEntries(params.entries()))
  const query = parsed.success ? parsed.data : {}
  return { filters: toFilters(query), sort: query.sort ?? DEFAULT_SORT }
}

/** The same state, shaped for `useListWordsQuery`. */
export function toListQuery(state: LibraryState): ListQuery {
  const f = state.filters
  return {
    type: f.type === 'all' ? undefined : f.type,
    article: f.article === 'all' ? undefined : f.article,
    known: f.known === 'all' ? undefined : f.known,
    important: f.importantOnly ? '1' : undefined,
    cefr: f.cefr === 'all' ? undefined : f.cefr,
    multi: f.multiMeaningOnly ? '1' : undefined,
    q: f.q.trim() || undefined,
    sort: state.sort,
  }
}

export function serialiseLibraryState(state: LibraryState): URLSearchParams {
  const params = new URLSearchParams(filterSearchParams(state.filters))
  if (state.sort !== DEFAULT_SORT) params.set('sort', state.sort)
  return params
}

export interface UseLibraryState {
  state: LibraryState
  /** Replaces the affected half of the state and writes it back to the URL. */
  update: (patch: LibraryStatePatch) => void
  clearFilters: () => void
}

export function useLibraryState(): UseLibraryState {
  const [params, setParams] = useSearchParams()
  const state = useMemo(() => parseLibraryState(params), [params])

  const update = useCallback(
    (patch: LibraryStatePatch) => {
      const next: LibraryState = { ...state, ...patch }
      setParams(serialiseLibraryState(next), { replace: true })
    },
    [state, setParams],
  )

  const clearFilters = useCallback(() => {
    setParams(
      serialiseLibraryState({
        filters: { ...EMPTY_FILTERS, q: state.filters.q },
        sort: state.sort,
      }),
      { replace: true },
    )
  }, [state.sort, state.filters.q, setParams])

  return { state, update, clearFilters }
}
