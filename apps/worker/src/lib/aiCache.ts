/**
 * Tiny isolate-local answer cache for the instant Persian paths. Hover and tap
 * can start the same lookup twice, and two cues can share one selection and
 * sentence; sharing the in-flight promise turns those into one Gemini call.
 * Successful answers stay for a few minutes so a repeated tap is free even if
 * the client cache was cleared or a different tab asks.
 *
 * This is deliberately not a durable cache: isolate memory is small and the
 * browser already persists per-video answers.
 */
const TTL_MS = 5 * 60_000
const MAX_ENTRIES = 500

interface Entry {
  at: number
  value: unknown
}

const results = new Map<string, Entry>()
const inFlight = new Map<string, Promise<unknown>>()

/**
 * Runs `work` once per key. `keep` decides whether the resolved value is worth
 * caching (errors must not stick around for the whole TTL).
 */
export function cachedAiRequest<T>(
  key: string,
  work: () => Promise<T>,
  keep: (value: T) => boolean,
): Promise<T> {
  const hit = results.get(key)
  if (hit && Date.now() - hit.at < TTL_MS) return Promise.resolve(hit.value as T)

  const running = inFlight.get(key)
  if (running) return running as Promise<T>

  const promise = work()
    .then((value) => {
      if (keep(value)) {
        if (results.size >= MAX_ENTRIES) {
          const oldest = results.keys().next().value
          if (typeof oldest === 'string') results.delete(oldest)
        }
        results.set(key, { at: Date.now(), value })
      }
      return value
    })
    .finally(() => {
      if (inFlight.get(key) === promise) inFlight.delete(key)
    })
  inFlight.set(key, promise)
  return promise
}

/** Tests need a clean slate; production isolates simply age entries out. */
export function clearAiRequestCache(): void {
  results.clear()
  inFlight.clear()
}
