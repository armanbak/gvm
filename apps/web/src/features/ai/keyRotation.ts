/**
 * Rotates interactive single-shot AI lookups across Gemini key slots when no
 * key is known to work. The worker maps `keyOffset` onto `keyOffset % keyCount`,
 * so consecutive cold taps start on the next key instead of pinning the first
 * one.
 *
 * The browser also remembers the slot that last answered for a model. Cloudflare
 * isolates come and go, so the worker's in-memory affinity alone cannot carry a
 * good key across taps; a stored slot lets the next request start on it even in
 * a fresh isolate. A failed tap leaves the last good slot in place because the
 * worker already skips keys that are cooling down.
 */
const BASE = Math.floor(Math.random() * 4096)
const SPAN = 4096
const SLOT_PREFIX = 'wortschatz.instant-key-slot.'
let cursor = 0

function slotStorageKey(model: string): string {
  return `${SLOT_PREFIX}${model}`
}

/** The last slot that answered for this model, or null when none is known. */
export function knownInteractiveKeySlot(model: string | undefined): number | null {
  if (!model || typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(slotStorageKey(model))
    if (raw === null) return null
    const slot = Number(raw)
    return Number.isInteger(slot) && slot >= 0 ? slot : null
  } catch {
    return null
  }
}

/** Remember a successful slot so a later tap can start there, even elsewhere. */
export function rememberInteractiveKeySlot(model: string | undefined, slot: number): void {
  if (!model || !Number.isInteger(slot) || slot < 0) return
  try {
    localStorage.setItem(slotStorageKey(model), String(slot))
  } catch {
    // Storage can be unavailable in private mode; rotation still works.
  }
}

/** Test hook: forget one model's remembered slot. */
export function forgetInteractiveKeySlot(model: string): void {
  try {
    localStorage.removeItem(slotStorageKey(model))
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

/** The next cold-start slot, sent to `POST /api/ai` as `keyOffset`. */
export function nextInteractiveKeyOffset(): number {
  const offset = BASE + cursor
  cursor = (cursor + 1) % SPAN
  return offset
}

/** Test hook: restart the rotation (the random base stays). */
export function resetInteractiveKeyOffset(): void {
  cursor = 0
}
