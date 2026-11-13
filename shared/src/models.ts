/**
 * The Gemini model list. Defined once so ids are easy to edit; the Settings page
 * and every AI dialog render their dropdowns from here and the worker validates
 * incoming model ids against it.
 */

export type ModelTier = 'flash' | 'lite'

export interface GeminiModel {
  id: string
  label: string
  tier: ModelTier
}

export const GEMINI_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', tier: 'flash' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', tier: 'flash' },
  { id: 'gemini-3.7-flash', label: 'Gemini 3.7 Flash', tier: 'flash' },
  { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash', tier: 'flash' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash', tier: 'flash' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite', tier: 'lite' },
] as const satisfies readonly GeminiModel[]

/** The id of one of the offered models. */
export type GeminiModelId = (typeof GEMINI_MODELS)[number]['id']

/**
 * The model the app asks for when the user has not picked one. Not the first
 * list entry: the dropdown stays ordered newest-first, while the default stays
 * the cheap, fast one.
 */
export const DEFAULT_MODEL_ID: GeminiModelId = 'gemini-3.5-flash-lite'

export function isModelId(id: string): boolean {
  return GEMINI_MODELS.some((m) => m.id === id)
}

export function modelLabel(id: string): string {
  return GEMINI_MODELS.find((m) => m.id === id)?.label ?? id
}
