/**
 * Shared vocabulary domain constants: word types, article/CEFR vocabularies and
 * the muted category colour palette. Kept in `/shared` so the worker validates
 * exactly the same values the UI renders.
 */

export const WORD_TYPES = ['noun', 'verb', 'phrase', 'adjective', 'adverb', 'other'] as const
export type WordType = (typeof WORD_TYPES)[number]

export const WORD_TYPE_LABELS: Record<WordType, string> = {
  noun: 'Noun',
  verb: 'Verb',
  phrase: 'Phrase',
  adjective: 'Adjective',
  adverb: 'Adverb',
  other: 'Other',
}

export const ARTICLES = ['der', 'die', 'das'] as const
export type Article = (typeof ARTICLES)[number]

export const KNOWN_STATUSES = ['unknown', 'known'] as const
export type KnownStatus = (typeof KNOWN_STATUSES)[number]

export const KNOWN_STATUS_LABELS: Record<KnownStatus, string> = {
  unknown: 'Unknown',
  known: 'Known',
}

export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const
export type CefrLevel = (typeof CEFR_LEVELS)[number]

export const REGISTERS = ['neutral', 'informal', 'formal'] as const
export type Register = (typeof REGISTERS)[number]

export const PREPOSITION_CASES = ['akkusativ', 'dativ'] as const
export type PrepositionCase = (typeof PREPOSITION_CASES)[number]

export const AUXILIARIES = ['haben', 'sein'] as const
export type Auxiliary = (typeof AUXILIARIES)[number]

/** Eight muted category presets. Never used as a large fill, only as a dot/bar. */
export const CATEGORY_COLORS = {
  slate: { light: '#64748B', dark: '#94A3B8' },
  indigo: { light: '#5563C1', dark: '#8A96E8' },
  teal: { light: '#3F9E9E', dark: '#6FC9C4' },
  sage: { light: '#7A9A6B', dark: '#A3C295' },
  sand: { light: '#A8834A', dark: '#CFA96B' },
  clay: { light: '#B4705A', dark: '#D1947E' },
  rose: { light: '#D4607A', dark: '#E58AA0' },
  plum: { light: '#8E6BAE', dark: '#AE8DD0' },
} as const

export type CategoryColor = keyof typeof CATEGORY_COLORS
export const CATEGORY_COLOR_KEYS = Object.keys(CATEGORY_COLORS) as CategoryColor[]

export const SORT_ORDERS = ['newest', 'az', 'important'] as const
export type SortOrder = (typeof SORT_ORDERS)[number]

export const MAX_EXPORT_BYTES = 2 * 1024 * 1024
export const MAX_IMPORT_WORDS = 2000
export const MAX_WORDS_PER_AI_BATCH = 10
