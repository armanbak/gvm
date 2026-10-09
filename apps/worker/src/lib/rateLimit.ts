/**
 * Per-IP ceiling for AI calls, kept in isolate memory on purpose: the worker is
 * stateless, so this is a soft guard against a runaway UI loop rather than a
 * billing control. Buckets are dropped once they fall out of the window.
 *
 * Sized for bulk imports: 200 words go out as 20 sequential batches, so the
 * window must comfortably hold a full import plus its retries. When the guard
 * trips it says exactly how long to wait, and the UI backs off visibly.
 */
const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 30

const hits = new Map<string, number[]>()

export interface AiRateLimit {
  allowed: boolean
  /** Seconds until the oldest hit slides out; 0 when allowed. */
  retryAfterSeconds: number
}

/** Room left in the current window, or how long until there is room. */
export function allowAiRequest(ip: string, now = Date.now()): AiRateLimit {
  const recent = (hits.get(ip) ?? []).filter((at) => now - at < WINDOW_MS)
  if (recent.length >= MAX_PER_WINDOW) {
    hits.set(ip, recent)
    const oldest = recent[0] ?? now
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000)),
    }
  }
  recent.push(now)
  hits.set(ip, recent)
  if (hits.size > 5_000) prune(now)
  return { allowed: true, retryAfterSeconds: 0 }
}

function prune(now: number): void {
  for (const [ip, times] of hits) {
    if (times.every((at) => now - at >= WINDOW_MS)) hits.delete(ip)
  }
}
