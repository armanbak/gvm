/**
 * Pure helpers for the Word Lab: direction detection, lemma cleaning and the
 * affix split that powers the morph animation. No React here so the logic is
 * unit testable under the node-based unit config.
 */

export type LabDirection = 'verb-to-noun' | 'noun-to-verb'
export type LabMode = LabDirection | 'auto'

export type LabTask = 'derive_noun_from_verb' | 'derive_verb_from_noun'

const LEADING_ARTICLE = /^(der|die|das)\s+/i

/** Drops a hurried leading article ("der Tisch" -> "Tisch"). */
export function cleanLemma(value: string): string {
  return value.trim().replace(LEADING_ARTICLE, '').trim().slice(0, 120)
}

/**
 * Heuristic for auto-detect: German infinitives end in -en/-ern/-eln (with an
 * optional "sich " prefix). Nouns are capitalised, adjectives usually are not
 * verbs, so everything else defaults to noun/adjective -> verb.
 */
export function looksLikeVerb(lemma: string): boolean {
  const lower = lemma.replace(/^sich\s+/i, '').trim().toLowerCase()
  return /(en|ern|eln)$/.test(lower) && lower.length >= 3
}

export function detectDirection(lemma: string, mode: LabMode): LabDirection {
  if (mode !== 'auto') return mode
  return looksLikeVerb(lemma) ? 'verb-to-noun' : 'noun-to-verb'
}

export function taskForDirection(direction: LabDirection): LabTask {
  return direction === 'verb-to-noun' ? 'derive_noun_from_verb' : 'derive_verb_from_noun'
}

export const DIRECTION_LABEL: Record<LabDirection, string> = {
  'verb-to-noun': 'Verb → Noun',
  'noun-to-verb': 'Noun → Verb',
}

/** Nominal suffixes highlighted when a noun "is born" from a verb. */
const NOUN_SUFFIXES = [
  'isierung',
  'schaft',
  'heit',
  'keit',
  'ung',
  'ion',
  'tum',
  'nis',
  'ling',
  'ei',
  'er',
  'e',
]

/**
 * Splits a lemma into stem + highlighted affix for the morph animation:
 * verb -> noun keeps the infinitive tail ("lauf|en"), noun -> verb peels a
 * nominal suffix ("Besprech|ung"). Falls back to the whole word as stem.
 */
export function splitAffix(lemma: string, direction: LabDirection): {
  stem: string
  affix: string
} {
  const word = lemma.trim()
  if (word.length < 3) return { stem: word, affix: '' }
  if (direction === 'verb-to-noun') {
    const lower = word.toLowerCase()
    for (const tail of ['ieren', 'ern', 'eln', 'en']) {
      if (lower.endsWith(tail) && word.length - tail.length >= 2) {
        return { stem: word.slice(0, word.length - tail.length), affix: word.slice(word.length - tail.length) }
      }
    }
    return { stem: word, affix: '' }
  }
  const lower = word.toLowerCase()
  for (const suffix of NOUN_SUFFIXES) {
    if (lower.endsWith(suffix) && word.length - suffix.length >= 2) {
      return { stem: word.slice(0, word.length - suffix.length), affix: word.slice(word.length - suffix.length) }
    }
  }
  return { stem: word, affix: '' }
}

/* ---------- session history (localStorage, best effort) ---------- */

export interface LabHistoryEntry {
  id: string
  /** Which tab produced this entry; missing on pre-tab entries means 'morph'. */
  kind: 'morph' | 'fade'
  source: string
  direction: LabDirection
  resultLemma: string
  resultType: string
  at: string
}

const HISTORY_KEY = 'wortschatz.lab-history.v1'
const HISTORY_LIMIT = 12

export function loadLabHistory(): LabHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    type RawHistoryEntry = Omit<LabHistoryEntry, 'kind'> & { kind?: LabHistoryEntry['kind'] }
    return parsed
      .filter(
        (entry): entry is RawHistoryEntry =>
          typeof entry === 'object' &&
          entry !== null &&
          typeof (entry as RawHistoryEntry).source === 'string' &&
          typeof (entry as RawHistoryEntry).resultLemma === 'string',
      )
      .map((entry): LabHistoryEntry => ({ ...entry, kind: entry.kind ?? 'morph' }))
      .slice(0, HISTORY_LIMIT)
  } catch {
    return []
  }
}

export function recordLabHistory(entry: LabHistoryEntry): LabHistoryEntry[] {
  const next = [entry, ...loadLabHistory()].slice(0, HISTORY_LIMIT)
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
  } catch {
    /* private mode: history simply does not survive */
  }
  return next
}

export function clearLabHistory(): void {
  try {
    localStorage.removeItem(HISTORY_KEY)
  } catch {
    /* nothing to clear */
  }
}
