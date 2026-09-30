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

export const GEMINI_MODELS: readonly GeminiModel[] = [
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', tier: 'flash' },
  { id: 'gemini-3.7-flash', label: 'Gemini 3.7 Flash', tier: 'flash' },
  { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash', tier: 'flash' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash', tier: 'flash' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite', tier: 'lite' },
] as const

export const DEFAULT_MODEL_ID = GEMINI_MODELS[0]!.id

export function isModelId(id: string): boolean {
  return GEMINI_MODELS.some((m) => m.id === id)
}

export function modelLabel(id: string): string {
  return GEMINI_MODELS.find((m) => m.id === id)?.label ?? id
}
