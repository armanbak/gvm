/**
 * Per-IP ceiling for AI calls, kept in isolate memory on purpose: the worker is
 * stateless, so this is a soft guard against a runaway UI loop rather than a
 * billing control. Buckets are dropped once they fall out of the window.
 */
const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 8

const hits = new Map<string, number[]>()

/** True when this address has room left in the current window. */
export function allowAiRequest(ip: string, now = Date.now()): boolean {
  const recent = (hits.get(ip) ?? []).filter((at) => now - at < WINDOW_MS)
  if (recent.length >= MAX_PER_WINDOW) {
    hits.set(ip, recent)
    return false
  }
  recent.push(now)
  hits.set(ip, recent)
  if (hits.size > 5_000) prune(now)
  return true
}

function prune(now: number): void {
  for (const [ip, times] of hits) {
    if (times.every((at) => now - at >= WINDOW_MS)) hits.delete(ip)
  }
}
