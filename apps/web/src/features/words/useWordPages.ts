import { useCallback, useEffect, useState } from 'react'
import type { ListQuery, StoredWord } from '@wortschatz/shared'
import { useListWordsQuery } from '../api/apiSlice'

const DEFAULT_PAGE_SIZE = 50

interface PageState {
  key: string
  cursor?: string
}

function dedupe(words: StoredWord[]): StoredWord[] {
  const seen = new Set<string>()
  const out: StoredWord[] = []
  for (const word of words) {
    if (seen.has(word.id)) continue
    seen.add(word.id)
    out.push(word)
  }
  return out
}

export interface WordPages {
  /** Everything loaded so far for the current filters. */
  words: StoredWord[]
  /** True while the first page of the current filters is still in flight. */
  isLoading: boolean
  /** True while a "load more" page is on the wire. */
  isFetchingMore: boolean
  error: unknown
  hasMore: boolean
  loadMore: () => void
  /** Back to page one — used after a bulk action reshapes the list. */
  reset: () => void
  refetch: () => void
}

/**
 * Keeps the pages of a filtered list together. Changing the filters starts over
 * from page one; `loadMore` appends the next cursor's worth of words.
 */
export function useWordPages(base: ListQuery, pageSize = DEFAULT_PAGE_SIZE): WordPages {
  const key = JSON.stringify(base)
  const [page, setPage] = useState<PageState>({ key })
  const awaitingReset = page.key !== key
  const cursor = awaitingReset ? undefined : page.cursor

  const { data, isFetching, error, refetch } = useListWordsQuery({
    ...base,
    limit: pageSize,
    cursor,
  })
  const [words, setWords] = useState<StoredWord[]>([])

  useEffect(() => {
    if (!data) return
    setWords((prev) => (cursor === undefined ? data.words : dedupe([...prev, ...data.words])))
    setPage({ key, cursor })
  }, [data, key, cursor])

  const reset = useCallback(() => {
    setPage({ key })
  }, [key])

  const loadMore = useCallback(() => {
    if (!data?.nextCursor) return
    setPage({ key, cursor: data.nextCursor })
  }, [data, key])

  return {
    words: awaitingReset ? (data?.words ?? []) : words,
    isLoading: !data && isFetching,
    isFetchingMore: isFetching && data !== undefined,
    error,
    hasMore: Boolean(data?.nextCursor),
    loadMore,
    reset,
    refetch,
  }
}
