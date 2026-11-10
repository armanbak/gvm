/**
 * Reading translation: a whole sentence or paragraph in, natural Persian out.
 * Kept separate from the word-entry prompt because a reader needs the sense of
 * a passage, not another dictionary entry.
 */
import { z } from 'zod'

export const translationResponseSchema = z.object({
  translation: z.string().trim().min(1).max(6000),
  note: z.string().trim().max(1200).nullable().default(null),
})
export type TranslationResponse = z.infer<typeof translationResponseSchema>

/**
 * Accepts a close-enough answer: the translation is the only hard requirement,
 * and a missing note is simply null.
 */
export function salvageTranslation(raw: unknown): TranslationResponse | null {
  if (typeof raw !== 'object' || raw === null) return null
  const record = raw as Record<string, unknown>
  const translation = typeof record['translation'] === 'string' ? record['translation'].trim() : ''
  if (!translation) return null
  const note = typeof record['note'] === 'string' ? record['note'].trim() : ''
  return {
    translation: translation.slice(0, 6000),
    note: note ? note.slice(0, 1200) : null,
  }
}
