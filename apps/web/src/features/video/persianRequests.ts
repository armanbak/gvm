import type { PersianResult } from './persian'

/**
 * Cross-cue in-flight dedupe. Two subtitle lines can show the same word and
 * sentence context, and hover plus tap often overlap; the worker cache catches
 * those too, but sharing the promise here avoids the second network round-trip
 * entirely (and works before the worker answer is cached).
 */
const pending = new Map<string, Promise<PersianResult>>()

export function dedupePersianRequest(
  key: string,
  start: () => Promise<PersianResult>,
): Promise<PersianResult> {
  const existing = pending.get(key)
  if (existing) return existing
  const promise = start().then(
    (result) => {
      if (pending.get(key) === promise) pending.delete(key)
      return result
    },
    (error: unknown) => {
      if (pending.get(key) === promise) pending.delete(key)
      throw error
    },
  )
  pending.set(key, promise)
  return promise
}

/** Test hook: forget an in-flight request left by an unmounted cue. */
export function clearPendingPersianRequests(): void {
  pending.clear()
}
