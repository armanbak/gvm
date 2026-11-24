/**
 * The instant bubble's Gemini key queue. The worker sends every request to
 * exactly one key at `keyOffset % keyCount`, so advancing the offset on every
 * lookup makes the configured keys behave as a wrapping queue: a failed key is
 * shown as-is, and Retry is the next request and therefore the next key.
 *
 * A random per-session base keeps fresh page loads from all starting on the
 * first key; the counter then moves every request to the next slot.
 */
const BASE = Math.floor(Math.random() * 4096)
const SPAN = 4096
let cursor = 0

/** The next queue slot, sent to `POST /api/ai` as `keyOffset`. */
export function nextInteractiveKeyOffset(): number {
  const offset = BASE + cursor
  cursor = (cursor + 1) % SPAN
  return offset
}

/** Test hook: restart the rotation (the random base stays). */
export function resetInteractiveKeyOffset(): void {
  cursor = 0
}
