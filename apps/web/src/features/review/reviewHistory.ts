import type { AiReviewInvalid, AiReviewResponse } from '@wortschatz/shared'

/** One checked text, kept on this device so the learner can revisit it. */
export interface ReviewHistoryEntry {
  id: string
  createdAt: string
  level: string
  topic: string | null
  text: string | null
  score: number
  examGrade: number
  review: AiReviewResponse
  invalid: AiReviewInvalid[]
}

const STORAGE_KEY = 'wortschatz.review.history'
const MAX_ENTRIES = 20

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function loadReviewHistory(): ReviewHistoryEntry[] {
  const store = storage()
  if (!store) return []
  try {
    const raw = store.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry): entry is ReviewHistoryEntry => {
      if (typeof entry !== 'object' || entry === null) return false
      const value = entry as Partial<ReviewHistoryEntry>
      return (
        typeof value.id === 'string' &&
        typeof value.createdAt === 'string' &&
        typeof value.level === 'string' &&
        typeof value.score === 'number' &&
        typeof value.examGrade === 'number' &&
        typeof value.review === 'object' &&
        value.review !== null
      )
    })
  } catch {
    return []
  }
}

export function saveReviewHistory(entries: ReviewHistoryEntry[]): void {
  const store = storage()
  if (!store) return
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)))
  } catch {
    // A full quota must never break the review itself.
  }
}

export function addReviewHistory(
  entry: Omit<ReviewHistoryEntry, 'id' | 'createdAt'>,
): ReviewHistoryEntry[] {
  const next: ReviewHistoryEntry[] = [
    {
      ...entry,
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
    },
    ...loadReviewHistory(),
  ].slice(0, MAX_ENTRIES)
  saveReviewHistory(next)
  return next
}

export function removeReviewHistory(id: string): ReviewHistoryEntry[] {
  const next = loadReviewHistory().filter((entry) => entry.id !== id)
  saveReviewHistory(next)
  return next
}

export function clearReviewHistory(): void {
  storage()?.removeItem(STORAGE_KEY)
}

export function scoreLabel(score: number): string {
  if (score >= 85) return 'Sehr gut'
  if (score >= 70) return 'Gut'
  if (score >= 55) return 'Befriedigend'
  if (score >= 40) return 'Ausreichend'
  return 'Nicht bestanden'
}
