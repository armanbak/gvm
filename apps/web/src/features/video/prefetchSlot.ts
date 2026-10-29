/**
 * Rotates prefetch batches across key slots so they do not pin one key.
 * `batchIndex` is capped by the request schema, so the counter wraps instead
 * of growing forever during a long session.
 */
let cursor = 0
const MAX_BATCH_INDEX = 1000

export function nextPrefetchSlot(): number {
  const slot = cursor
  cursor = (cursor + 1) % MAX_BATCH_INDEX
  return slot
}

/** Test hook: make the first batch deterministic again. */
export function resetPrefetchSlot(): void {
  cursor = 0
}
