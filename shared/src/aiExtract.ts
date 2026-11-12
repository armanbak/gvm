import { z } from 'zod'

/**
 * Word extraction from a photo of a marked-up German text. The learner says
 * which marks matter (all, highlighter, circle, underline) and, for a
 * highlighter, which colour; the model returns the German words or phrases
 * under those marks in reading order.
 */

export const EXTRACT_MARKINGS = ['all', 'highlight', 'circle', 'underline'] as const
export type ExtractMarking = (typeof EXTRACT_MARKINGS)[number]

export const EXTRACT_MARKING_LABELS: Record<ExtractMarking, string> = {
  all: 'Any mark',
  highlight: 'Highlighter',
  circle: 'Circled',
  underline: 'Underlined',
}

export const EXTRACT_COLORS = ['yellow', 'green', 'blue', 'pink', 'purple', 'orange'] as const
export type ExtractColor = (typeof EXTRACT_COLORS)[number]

export const aiExtractItemSchema = z.object({
  /** German word or phrase exactly as it appears under the mark. */
  word: z.string().trim().min(1).max(120),
  /** Optional German context, e.g. the sentence around a verb + preposition. */
  context: z.string().trim().max(300).nullable().default(null),
})
export type AiExtractItem = z.infer<typeof aiExtractItemSchema>

export const aiExtractResponseSchema = z.object({
  words: z.array(aiExtractItemSchema).max(100),
})
export type AiExtractResponse = z.infer<typeof aiExtractResponseSchema>

export const EXTRACT_SYSTEM_PROMPT = `You read a photo of a German text that a learner marked while studying. Extract the marked words or phrases as vocabulary entries.

OUTPUT
Return exactly one JSON object and nothing else:
{"words": [{"word": string, "context": string|null}]}
The last character must be "}". No markdown, no prose, no extra fields.

MARKING RULE
Only extract text that carries the requested mark. If the request says "Any mark", include every highlighted, circled or underlined word or phrase. If a colour is named, take only marks of that colour. Never return unmarked words, headings, page numbers or the learner's own notes in another language.

WORD RULE
1. Return the German word as it is used in the text, in reading order, without duplicates.
2. For a noun, include the article that appears in the text when one is written there; otherwise return the noun alone.
3. For a verb with a preposition and its object, return the whole chunk the learner marked, for example "sich für etwas interessieren" or "warten auf den Bus". Do not split a marked phrase into single words.
4. Keep separable verbs together when the mark covers both parts. If the mark covers only the prefix or only the stem and the other part is clearly in the same sentence, return the full infinitive and put the sentence in "context".
5. Put the surrounding German sentence in "context" when it is needed to understand a verb, a preposition or a separable form; otherwise null.
6. If no mark matches, return {"words": []}. Never invent a word that is not visible in the photo.`

export function extractTaskBlock(marking: ExtractMarking, color: string | null): string {
  const mark =
    marking === 'all'
      ? 'any marked text (highlighted, circled or underlined)'
      : marking === 'highlight'
        ? `text highlighted${color ? ` in ${color}` : ''}`
        : marking === 'circle'
          ? 'circled text'
          : 'underlined text'
  return `TASK: Read the attached photo and return every German word or phrase that is ${mark}. Keep reading order and remove duplicates. The photo is the only source; do not add words that are not marked.`
}
