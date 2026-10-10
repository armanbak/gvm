import { useCallback, useEffect, useRef, useState } from 'react'
import type { ListQuery, StoredWord } from '@wortschatz/shared'
import { useLazyListWordsQuery, useListWordsQuery } from '../api/apiSlice'

const DEFAULT_PAGE_SIZE = 50
/** Select-all pages big so a whole scope loads in few requests. */
const LOAD_ALL_PAGE_SIZE = 200
/** Absolute safety net: 50 full pages (10k words) is far beyond any real library. */
const MAX_LOAD_ALL_PAGES = 50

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

export interface LoadAllResult {
  /** True when filters changed or the page unmounted mid-load: use nothing. */
  cancelled: boolean
  /**
   * True when the 10k-word safety net stopped the drain early. Bulk actions
   * themselves run chunked, so this only fires for unrealistically huge scopes.
   */
  truncated: boolean
  /**
   * Every word drained, deduped. The caller selects from this — never from a
   * render-time ref, which may still hold the pre-load page when the await
   * resolves ahead of the re-render commit.
   */
  words: StoredWord[]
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
  /**
   * Loads every remaining page so the caller can act on the whole list
   * (select-all). Resolves cancelled when the filters change underneath it.
   */
  loadAll: () => Promise<LoadAllResult>
  /** True while loadAll is running. */
  isLoadingAll: boolean
  /** Back to page one — used after a bulk action reshapes the list. */
  reset: () => void
  refetch: () => void
  /**
   * Patch loaded words in place (star, known, edit): the page and the scroll
   * position stay exactly where they are.
   */
  patchWords: (wordIds: string[], patch: (word: StoredWord) => StoredWord) => void
  /**
   * Drop words from the loaded list in place (remove, move away, delete):
   * everything else keeps its page and position.
   */
  removeWords: (wordIds: string[]) => void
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
  const [fetchPage] = useLazyListWordsQuery()
  const [words, setWords] = useState<StoredWord[]>([])
  const [loadingAll, setLoadingAll] = useState(false)
  const loadingAllRef = useRef(false)
  // Set when loadAll drained the list: Load more has nothing left to fetch.
  const [loadedAllKey, setLoadedAllKey] = useState<string | null>(null)
  // Bumped on reset and unmount so a loadAll loop never merges stale pages.
  const generationRef = useRef(0)

  useEffect(() => {
    if (!data) return
    // A drained list stays drained: background refetches of page one must
    // not shrink it back. reset() clears this once the list truly changes.
    if (loadedAllKey === key) return
    setWords((prev) => (cursor === undefined ? data.words : dedupe([...prev, ...data.words])))
    setPage({ key, cursor })
  }, [data, key, cursor, loadedAllKey])

  useEffect(() => () => {
    generationRef.current += 1
  }, [])

  // A new query abandons everything in flight: a loadAll loop from the old
  // filters must never merge its pages into the new list.
  useEffect(() => {
    generationRef.current += 1
    setLoadingAll(false)
    loadingAllRef.current = false
  }, [key])

  const reset = useCallback(() => {
    generationRef.current += 1
    setLoadingAll(false)
    loadingAllRef.current = false
    setLoadedAllKey(null)
    setPage({ key })
  }, [key])

  const loadMore = useCallback(() => {
    if (!data?.nextCursor || loadingAllRef.current) return
    setPage({ key, cursor: data.nextCursor })
  }, [data, key])

  const patchWords = useCallback(
    (wordIds: string[], patch: (word: StoredWord) => StoredWord) => {
      if (wordIds.length === 0) return
      const ids = new Set(wordIds)
      setWords((prev) => prev.map((word) => (ids.has(word.id) ? patch(word) : word)))
    },
    [],
  )

  const removeWords = useCallback((wordIds: string[]) => {
    if (wordIds.length === 0) return
    const ids = new Set(wordIds)
    setWords((prev) => prev.filter((word) => !ids.has(word.id)))
  }, [])

  const loadAll = useCallback(async (): Promise<LoadAllResult> => {
    if (loadingAllRef.current) return { cancelled: true, truncated: false, words: [] }
    const generation = generationRef.current + 1
    generationRef.current = generation
    loadingAllRef.current = true
    setLoadingAll(true)
    try {
      const acc: StoredWord[] = []
      let next: string | undefined
      let truncated = false
      for (let round = 0; round < MAX_LOAD_ALL_PAGES; round += 1) {
        if (generationRef.current !== generation)
          return { cancelled: true, truncated: false, words: [] }
        const fetched = await fetchPage(
          { ...base, limit: LOAD_ALL_PAGE_SIZE, cursor: next },
          true,
        ).unwrap()
        if (generationRef.current !== generation)
          return { cancelled: true, truncated: false, words: [] }
        acc.push(...fetched.words)
        // A cursor that never advances (or an empty page that claims more)
        // would loop forever on a confused server or a stale mock.
        if (!fetched.nextCursor || fetched.nextCursor === next || fetched.words.length === 0) break
        next = fetched.nextCursor
        if (round === MAX_LOAD_ALL_PAGES - 1) truncated = true
      }
      if (generationRef.current !== generation)
        return { cancelled: true, truncated: false, words: [] }
      const drained = dedupe(acc)
      setWords(drained)
      setLoadedAllKey(key)
      return { cancelled: false, truncated, words: drained }
    } finally {
      if (generationRef.current === generation) {
        loadingAllRef.current = false
        setLoadingAll(false)
      }
    }
  }, [base, fetchPage, key])

  return {
    words: awaitingReset ? (data?.words ?? []) : words,
    isLoading: !data && isFetching,
    isFetchingMore: isFetching && data !== undefined,
    error,
    hasMore: loadedAllKey === key ? false : Boolean(data?.nextCursor),
    loadMore,
    loadAll,
    isLoadingAll: loadingAll,
    reset,
    refetch,
    patchWords,
    removeWords,
  }
}
