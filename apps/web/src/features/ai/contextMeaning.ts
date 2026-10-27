import type { AiWord } from '@wortschatz/shared'

/** Persian comparisons ignore spacing and the decorative ZWNJ so "می‌روم" matches "می روم". */
function normalizePersian(value: string): string {
  return value
    .trim()
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('fa')
}

/** The sentence-specific meaning, unless the model repeated the general one. */
export function contextMeaningFor(word: AiWord): string | null {
  const context = word.contextMeaning?.trim()
  if (!context) return null
  const general = word.meanings.find((meaning) => meaning.isMain) ?? word.meanings[0]
  if (!general) return context
  return normalizePersian(general.persian) === normalizePersian(context) ? null : context
}

/** The note stored with a saved word: only a genuinely distinct sentence meaning. */
export function contextNoteFor(word: AiWord, sentence: string | null | undefined): string | null {
  const context = contextMeaningFor(word)
  const source = sentence?.trim()
  if (!context || !source) return null
  const nuance = word.contextNote?.trim()
  return [`In this sentence: “${source}” — ${context}`, nuance].filter(Boolean).join('\n')
}
