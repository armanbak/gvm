import type { Word } from '@wortschatz/shared'

/** Denormalised text stored in the `words_fts` shadow table for one word. */
export interface FtsText {
  lemma: string
  persian: string
  german: string
  examples: string
}

/** Flattens a word into the four searchable columns the FTS index carries. */
export function buildFtsText(word: Word): FtsText {
  const similarOf = (m: Word['meanings'][number]) => m.similarWords ?? []
  return {
    lemma: word.lemma,
    persian: word.meanings
      .flatMap((m) => [m.persian, ...similarOf(m).map((s) => s.differenceFa)])
      .join(' '),
    german: word.meanings
      .flatMap((m) => [m.germanExplanation, ...similarOf(m).map((s) => s.word)])
      .join(' '),
    examples: word.meanings
      .flatMap((m) => m.examples)
      .map((e) => e.german)
      .join(' '),
  }
}

const NON_WORD = /[^\p{L}\p{N}]+/gu
const MAX_TOKENS = 8

/**
 * Turns user input into a safe FTS5 MATCH expression: punctuation is dropped,
 * tokens are ANDed, and the final token gets a `*` so "bahn" finds "Bahnhof".
 * Returns `null` when the query has no searchable characters at all.
 */
export function toFtsQuery(input: string): string | null {
  const tokens = input.toLowerCase().split(NON_WORD).filter(Boolean).slice(0, MAX_TOKENS)
  if (!tokens.length) return null
  return tokens
    .map((token, index) => (index === tokens.length - 1 ? `${token}*` : token))
    .join(' AND ')
}

/**
 * Title-only search: every token must match the lemma column, so Persian
 * meanings, German explanations and examples never produce hits.
 */
export function toFtsLemmaQuery(input: string): string | null {
  const base = toFtsQuery(input)
  if (!base) return null
  return base
    .split(' AND ')
    .map((token) => `{lemma} : ${token}`)
    .join(' AND ')
}
