/**
 * Shared "the reader is waiting" signal for Watch. Background prefetch checks
 * it before starting a batch and pauses for a moment after a tap or queue
 * lookup, so an interactive request never competes with speculative warming.
 */
const QUIET_AFTER_INTERACTIVE_MS = 750

let active = 0
let lastInteractiveAt = 0

export function beginInteractiveAi(now = Date.now()): void {
  active += 1
  lastInteractiveAt = now
}

export function endInteractiveAi(now = Date.now()): void {
  active = Math.max(0, active - 1)
  lastInteractiveAt = now
}

/** True when no interactive lookup is in flight and the last one has settled. */
export function prefetchMayRun(now = Date.now()): boolean {
  return active === 0 && now - lastInteractiveAt >= QUIET_AFTER_INTERACTIVE_MS
}

/** Test hook: forget any in-flight count left by a failed test. */
export function resetAiActivity(): void {
  active = 0
  lastInteractiveAt = 0
}
