import { useEffect, useMemo, useState } from 'react'
import type { StoredWord } from '@wortschatz/shared'
import {
  useLazyListWordsQuery,
  useListCategoriesQuery,
  useListSectionsQuery,
  useListWordsQuery,
} from '../api/apiSlice'
import { computeDashboardStats, type DashboardStats } from './dashboardStats'

const PAGE_SIZE = 200
/** 50 pages of 200 words: far beyond any real library, and never loops forever. */
const MAX_EXTRA_PAGES = 49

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

export interface DashboardData {
  stats: DashboardStats | null
  /** Every word drained across pages, so section membership is exact. */
  wordCount: number
  isLoading: boolean
  isError: boolean
  refetch: () => void
}

/**
 * Client-side aggregation over the words the library API already serves: the
 * first page subscribes to the `Words` cache tag (so grading in Learn refreshes
 * the dashboard), then the remaining pages are drained in the background.
 */
export function useDashboardStats(): DashboardData {
  const categoriesQuery = useListCategoriesQuery()
  const sectionsQuery = useListSectionsQuery()
  const firstPage = useListWordsQuery({ limit: PAGE_SIZE, cursor: undefined })
  const [fetchPage] = useLazyListWordsQuery()

  const [extra, setExtra] = useState<StoredWord[]>([])
  const [draining, setDraining] = useState(false)
  const [drainError, setDrainError] = useState(false)

  const firstData = firstPage.data

  useEffect(() => {
    if (!firstData || !firstData.nextCursor) {
      setExtra([])
      setDraining(false)
      return
    }
    let cancelled = false
    setDraining(true)
    setDrainError(false)
    void (async () => {
      try {
        const acc: StoredWord[] = []
        let next: string | undefined = firstData.nextCursor ?? undefined
        for (let round = 0; round < MAX_EXTRA_PAGES; round += 1) {
          if (cancelled) return
          if (!next) break
          const page = await fetchPage({ limit: PAGE_SIZE, cursor: next }).unwrap()
          if (cancelled) return
          acc.push(...page.words)
          if (!page.nextCursor || page.words.length === 0) break
          next = page.nextCursor
        }
        if (!cancelled) setExtra(acc)
      } catch {
        if (!cancelled) setDrainError(true)
      } finally {
        if (!cancelled) setDraining(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [fetchPage, firstData])

  const words = useMemo(
    () => dedupe([...(firstData?.words ?? []), ...extra]),
    [extra, firstData],
  )

  const stats = useMemo(() => {
    if (!categoriesQuery.data || !sectionsQuery.data || !firstData) return null
    return computeDashboardStats(
      categoriesQuery.data.categories,
      sectionsQuery.data.sections,
      words,
    )
  }, [categoriesQuery.data, firstData, sectionsQuery.data, words])

  const isLoading =
    categoriesQuery.isLoading ||
    sectionsQuery.isLoading ||
    (!firstData && firstPage.isFetching) ||
    (stats === null && !firstPage.isError)

  const isError =
    categoriesQuery.isError || sectionsQuery.isError || firstPage.isError || drainError

  return {
    stats,
    wordCount: words.length,
    isLoading: isLoading || draining,
    isError,
    refetch: () => {
      void categoriesQuery.refetch()
      void sectionsQuery.refetch()
      void firstPage.refetch()
    },
  }
}
