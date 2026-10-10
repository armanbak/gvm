/**
 * User-facing settings. Kept free of Zod so the app shell can import the
 * defaults without pulling the whole validation layer into the initial bundle.
 */

export type ThemeChoice = 'light' | 'dark' | 'system'

/** How the AI should shape the lemmas it returns. */
export type LemmaForm = 'input' | 'infinitive' | 'base'

/** How much the model may think before answering word tasks. */
export type ThinkingLevel = 'low' | 'medium' | 'high'

/** Which word-generation prompt to use: the detailed one or the classic one. */
export type PromptVersion = 'classic' | 'detailed'

/** Words the library loads per page. `-1` loads everything at once. */
export const WORDS_PER_PAGE_OPTIONS = [10, 25, 50, 100, -1] as const
export type WordsPerPage = (typeof WORDS_PER_PAGE_OPTIONS)[number]

export interface Settings {
  theme: ThemeChoice
  showPersian: boolean
  defaultModel: string
  askForProofread: boolean
  /** How the AI should shape the lemmas it returns: as typed, verbs as infinitive, or everything as base form. */
  lemmaForm: LemmaForm
  /** Accept entries with empty optional fields (e.g. adjectives without a superlative) instead of rejecting them. */
  flexibleFields: boolean
  /**
   * Legacy predecessor of `lemmaForm`. Accepted for old stored settings and
   * migrated by `normalizeSettings`; new code should read `lemmaForm`.
   */
  verbsToInfinitive?: boolean
  /** Keep the library action button pinned to the bottom-right corner. */
  fabLocked: boolean
  /** Show the theme switch inside the header quick-access menu. */
  showQuickTheme: boolean
  /** Show the Persian-text toggle inside the header quick-access menu. */
  showQuickPersian: boolean
  /** Show sign out inside the header quick-access menu. */
  showQuickSignOut: boolean
  /** Words per AI request (1-5). Fewer words per request means fewer cut-off answers. */
  aiBatchSize: number
  /** Sampling temperature for word generation (0-1). Lower is more exact. */
  temperature: number
  /** How much the model thinks before answering word tasks. */
  thinkingLevel: ThinkingLevel
  /** Which word-generation prompt to use: the detailed one or the classic one. */
  promptVersion: PromptVersion
  /** Words the library loads per page; -1 loads everything at once. */
  wordsPerPage: WordsPerPage
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  showPersian: true,
  defaultModel: 'gemini-3.8-flash',
  askForProofread: false,
  lemmaForm: 'input',
  flexibleFields: true,
  fabLocked: true,
  showQuickTheme: true,
  showQuickPersian: true,
  showQuickSignOut: true,
  aiBatchSize: 5,
  temperature: 0.2,
  thinkingLevel: 'medium',
  promptVersion: 'detailed',
  wordsPerPage: 10,
}

/**
 * Merges stored settings over the defaults and migrates the legacy
 * `verbsToInfinitive` toggle into the `lemmaForm` choice. Old browsers and
 * DB rows that never heard of the new keys keep working.
 */
export function normalizeSettings(raw: Partial<Settings>): Settings {
  const merged = { ...DEFAULT_SETTINGS, ...raw }
  if (
    raw.lemmaForm !== 'input' &&
    raw.lemmaForm !== 'infinitive' &&
    raw.lemmaForm !== 'base' &&
    raw.verbsToInfinitive === true
  ) {
    merged.lemmaForm = 'infinitive'
  }
  // Old browsers and DB rows that never heard of the page size keep working.
  const perPage = raw.wordsPerPage
  if (perPage !== 10 && perPage !== 25 && perPage !== 50 && perPage !== 100 && perPage !== -1) {
    merged.wordsPerPage = DEFAULT_SETTINGS.wordsPerPage
  }
  // Batches larger than 5 no longer exist: long entries need small batches.
  if (!Number.isFinite(raw.aiBatchSize) || (raw.aiBatchSize as number) > 5) {
    merged.aiBatchSize = DEFAULT_SETTINGS.aiBatchSize
  }
  const temperature = raw.temperature
  merged.temperature =
    typeof temperature === 'number' && Number.isFinite(temperature)
      ? Math.min(1, Math.max(0, Math.round(temperature * 100) / 100))
      : DEFAULT_SETTINGS.temperature
  if (raw.thinkingLevel !== 'low' && raw.thinkingLevel !== 'medium' && raw.thinkingLevel !== 'high') {
    merged.thinkingLevel = DEFAULT_SETTINGS.thinkingLevel
  }
  if (raw.promptVersion !== 'classic' && raw.promptVersion !== 'detailed') {
    merged.promptVersion = DEFAULT_SETTINGS.promptVersion
  }
  return merged
}
