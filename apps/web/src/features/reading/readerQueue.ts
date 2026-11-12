/**
 * A small reading queue kept on this device. The learner collects words or
 * phrases while reading, then sends the whole batch to the AI dialog once.
 */

const STORAGE_KEY = 'wortschatz.reader.queue'
const MAX_QUEUE = 60

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function loadReaderQueue(): string[] {
  const store = storage()
  if (!store) return []
  try {
    const raw = store.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
  } catch {
    return []
  }
}

function persist(queue: string[]): string[] {
  const store = storage()
  if (store) {
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(queue.slice(0, MAX_QUEUE)))
    } catch {
      // A full quota must never stop the reader.
    }
  }
  return queue.slice(0, MAX_QUEUE)
}

export function addReaderQueue(text: string): string[] {
  const clean = text.trim()
  if (!clean) return loadReaderQueue()
  const current = loadReaderQueue()
  const exists = current.some((entry) => entry.toLocaleLowerCase('de') === clean.toLocaleLowerCase('de'))
  return persist(exists ? current : [clean, ...current])
}

export function removeReaderQueue(text: string): string[] {
  return persist(loadReaderQueue().filter((entry) => entry !== text))
}

export function clearReaderQueue(): void {
  storage()?.removeItem(STORAGE_KEY)
}
