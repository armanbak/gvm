import { z } from 'zod'
import { aiReadingResponseSchema, type AiReadingResponse } from './aiReadingPractice'

/**
 * A generated reading passage kept for later. The whole validated AI answer
 * travels as JSON, and every saved text owns a word-list section so the words
 * a reader taps out of it land in their own library shelf.
 */

export const saveReadingTextInputSchema = z.object({
  reading: aiReadingResponseSchema,
  /** Optional theme the text was generated for. */
  topic: z.string().trim().max(120).default(''),
})
export type SaveReadingTextInput = z.infer<typeof saveReadingTextInputSchema>

export interface SavedReadingText {
  id: string
  title: string
  level: string
  topic: string
  reading: AiReadingResponse
  /** Section created for this text; words saved while reading land here. */
  sectionId: string
  createdAt: string
  updatedAt: string
}
