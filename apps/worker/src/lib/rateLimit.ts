/**
 * Per-IP ceiling for AI calls, kept in isolate memory on purpose: the worker is
 * stateless, so this is a soft guard against a runaway UI loop rather than a
 * billing control. Buckets are dropped once they fall out of the window.
 *
 * Interactive and prefetch calls use separate buckets so a background planner
 * can never consume the taps the reader is waiting on. Prefetch is still
 * capped: a tab that keeps seeking must not turn into an unbounded AI stream.
 */
const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 30
const MAX_PREFETCH_PER_WINDOW = 60

const interactiveHits = new Map<string, number[]>()
const prefetchHits = new Map<string, number[]>()

export interface AiRateLimit {
  allowed: boolean
  /** Seconds until the oldest hit slides out; 0 when allowed. */
  retryAfterSeconds: number
}

function allow(
  hits: Map<string, number[]>,
  max: number,
  ip: string,
  now: number,
): AiRateLimit {
  const recent = (hits.get(ip) ?? []).filter((at) => now - at < WINDOW_MS)
  if (recent.length >= max) {
    hits.set(ip, recent)
    const oldest = recent[0] ?? now
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000)),
    }
  }
  recent.push(now)
  hits.set(ip, recent)
  if (hits.size > 5_000) prune(hits, now)
  return { allowed: true, retryAfterSeconds: 0 }
}

/** Room left for an interactive AI call, or how long until there is room. */
export function allowAiRequest(ip: string, now = Date.now()): AiRateLimit {
  return allow(interactiveHits, MAX_PER_WINDOW, ip, now)
}

/**
 * Background prefetch has its own, larger bucket. It is still a soft guard:
 * the client already limits lookahead and dedupes words.
 */
export function allowPrefetchRequest(ip: string, now = Date.now()): AiRateLimit {
  return allow(prefetchHits, MAX_PREFETCH_PER_WINDOW, ip, now)
}

function prune(hits: Map<string, number[]>, now: number): void {
  for (const [ip, times] of hits) {
    if (times.every((at) => now - at >= WINDOW_MS)) hits.delete(ip)
  }
}
