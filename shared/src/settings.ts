/**
 * User-facing settings. Kept free of Zod so the app shell can import the
 * defaults without pulling the whole validation layer into the initial bundle.
 */

export type ThemeChoice = 'light' | 'dark' | 'system'

export interface Settings {
  theme: ThemeChoice
  showPersian: boolean
  defaultModel: string
  askForProofread: boolean
  /** Conjugated verb forms sent to AI come back as infinitive entries. */
  verbsToInfinitive: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  showPersian: true,
  defaultModel: 'gemini-3.8-flash',
  askForProofread: false,
  verbsToInfinitive: false,
}
