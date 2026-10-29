import type { AiWord } from '@wortschatz/shared'

const PERSIAN_TEXT = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/u

/** True when a note contains Persian script, so "hide Persian" can respect it. */
export function hasPersianText(value: string): boolean {
  return PERSIAN_TEXT.test(value)
}

/** Collapse line breaks and repeated spaces before storing or showing text. */
function normalizeSpaces(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

/** Persian comparisons ignore spacing, ZWNJ, diacritics and trailing punctuation. */
function normalizePersian(value: string): string {
  return normalizeSpaces(
    value
      .replace(/[\u064B-\u065F\u0670]/g, '')
      .replace(/\u200c/g, ' '),
  )
    .replace(/[.،,؛;!?؟]+$/u, '')
    .toLocaleLowerCase('fa')
}

/** The sentence-specific meaning, unless it repeats one of the general ones. */
export function contextMeaningFor(word: AiWord): string | null {
  const context = normalizeSpaces(word.contextMeaning ?? '')
  if (!context) return null
  const key = normalizePersian(context)
  const general = word.meanings.some((meaning) => normalizePersian(meaning.persian) === key)
  return general ? null : context
}

/** A nuance adds something beyond the meaning it is meant to explain. */
function isRedundantNuance(nuance: string, context: string, word: AiWord): boolean {
  const note = normalizePersian(nuance)
  if (!note) return true
  const meaning = normalizePersian(context)
  if (note === meaning || meaning.includes(note)) return true
  return word.meanings.some((entry) => normalizePersian(entry.persian) === note)
}

/**
 * The note stored with a saved word: only a genuinely distinct sentence
 * meaning, quoting the exact tapped line rather than the wider cue window.
 */
export function contextNoteFor(
  word: AiWord,
  sentence: string | null | undefined,
  cue?: string | null,
): string | null {
  const context = contextMeaningFor(word)
  if (!context) return null
  const source = normalizeSpaces(cue ?? '') || normalizeSpaces(sentence ?? '')
  if (!source) return null
  const nuance = normalizeSpaces(word.contextNote ?? '')
  const extra = nuance && !isRedundantNuance(nuance, context, word) ? nuance : null
  return [`In this sentence: “${source}” — ${context}`, extra].filter(Boolean).join('\n')
}

export interface SentenceNote {
  sentence: string
  meaning: string
  nuance: string | null
}

/** Reads the note format written by `contextNoteFor`; other notes stay raw. */
export function parseContextNote(note: string | null | undefined): SentenceNote | null {
  const text = note?.trim()
  if (!text) return null
  const [first, ...rest] = text.split(/\r?\n/)
  if (!first) return null
  const match = /^In this sentence:\s*[“"](.+)["”]\s*—\s*(.+)$/u.exec(first)
  if (!match) return null
  return {
    sentence: match[1]!.trim(),
    meaning: match[2]!.trim(),
    nuance: normalizeSpaces(rest.join(' ')) || null,
  }
}
