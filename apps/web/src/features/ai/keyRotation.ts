/**
 * Rotates interactive single-shot AI lookups across Gemini key slots. The
 * worker maps `keyOffset` onto `keyOffset % keyCount`, so consecutive taps
 * start on the next key instead of reusing the last one that answered — the
 * same spreading *Add with AI* gets from its per-batch `keyOffset`.
 *
 * A random per-session base keeps fresh page loads from all starting on the
 * first key; the counter then moves every request to the next slot.
 */
const BASE = Math.floor(Math.random() * 4096)
const SPAN = 4096
let cursor = 0

/** The next start slot, sent to `POST /api/ai` as `keyOffset`. */
export function nextInteractiveKeyOffset(): number {
  const offset = BASE + cursor
  cursor = (cursor + 1) % SPAN
  return offset
}

/** Test hook: restart the rotation (the random base stays). */
export function resetInteractiveKeyOffset(): void {
  cursor = 0
}
