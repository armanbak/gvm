import { normalizeGermanLemma } from '@wortschatz/shared'

export interface LemmaSplit<T> {
  /** First occurrence of every lemma: the entries worth saving. */
  unique: T[]
  /** Later occurrences plus everything whose lemma the library already has. */
  duplicates: T[]
}

/**
 * Splits entries by normalized lemma. The first occurrence wins; a lemma in
 * `known` is treated as already taken. Empty lemmas cannot be compared and
 * stay unique, so a broken entry is still reported by the save itself.
 */
export function splitByLemma<T>(
  entries: T[],
  lemmaOf: (entry: T) => string,
  known: Iterable<string> = [],
): LemmaSplit<T> {
  const seen = new Set<string>()
  for (const lemma of known) {
    const key = normalizeGermanLemma(lemma)
    if (key) seen.add(key)
  }
  const unique: T[] = []
  const duplicates: T[] = []
  for (const entry of entries) {
    const key = normalizeGermanLemma(lemmaOf(entry))
    if (key && seen.has(key)) {
      duplicates.push(entry)
      continue
    }
    if (key) seen.add(key)
    unique.push(entry)
  }
  return { unique, duplicates }
}
