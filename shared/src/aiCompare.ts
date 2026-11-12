import { z } from 'zod'
import { CEFR_LEVELS } from './constants'

/**
 * Word comparison for the Lab: two to eight German words explained against
 * each other, with Persian nuance and one German example per word. The wire
 * shape is flat so Gemini's `responseSchema` can describe it.
 */

export const aiCompareItemSchema = z.object({
  word: z.string().trim().min(1).max(80),
  /** The core meaning in Persian. */
  meaning: z.string().trim().min(1).max(300),
  /** How this word differs from the others, in Persian. */
  nuance: z.string().trim().min(1).max(600),
  /** One natural German example that shows this word's specific use. */
  example: z.string().trim().min(1).max(300),
  level: z.enum(CEFR_LEVELS).nullable().default(null),
})
export type AiCompareItem = z.infer<typeof aiCompareItemSchema>

export const aiComparePairSchema = z.object({
  a: z.string().trim().min(1).max(80),
  b: z.string().trim().min(1).max(80),
  /** The practical difference between the pair, in Persian. */
  difference: z.string().trim().min(1).max(600),
})
export type AiComparePair = z.infer<typeof aiComparePairSchema>

export const aiCompareSchema = z.object({
  /** One short Persian paragraph that names the shared idea and the split. */
  summary: z.string().trim().min(1).max(1200),
  items: z.array(aiCompareItemSchema).min(2).max(8),
  pairs: z.array(aiComparePairSchema).max(28).default([]),
})
export type AiCompareResponse = z.infer<typeof aiCompareSchema>

export const COMPARE_SYSTEM_PROMPT = `You are a German teacher for Persian-speaking learners. Your job is to explain how a small set of German words differ, so the learner can choose the right one.

OUTPUT
Return exactly one JSON object and nothing else:
{"summary": string, "items": [{"word": string, "meaning": string, "nuance": string, "example": string, "level": "A1"|"A2"|"B1"|"B2"|"C1"|"C2"|null}], "pairs": [{"a": string, "b": string, "difference": string}]}
The last character must be "}". No markdown, no prose before or after, no extra fields.

RULES
1. Return exactly one item per input word, in the same order, with "word" copied exactly as typed.
2. "meaning" is the shortest natural Persian equivalent for this word's core sense.
3. "nuance" is written in Persian. Say when this word is used instead of the others: register, intensity, transitivity, direction, formality, typical object or situation. Be concrete, not a dictionary list.
4. "example" is one short, natural German sentence that makes this word's difference visible. Do not translate it.
5. "summary" is two or three short sentences in Persian: what the words share and where they part ways.
6. "pairs" explains the most useful contrasts. Use the input spellings for "a" and "b". Only include a pair when the contrast teaches something; omit weak pairs.
7. Explain meaning and usage, never grammar tables. Never invent words that were not sent. If a word is misspelled, keep the input in "word" and mention the correct form inside "nuance". If a word is not German, say so in its nuance and leave "meaning" as a short note in Persian.
8. Write natural modern Persian with ی and ک, never Arabic ي or ك.`

/** Human-readable copy of the comparison prompt for a manual paste. */
export function compareTaskBlock(words: string[]): string {
  return `TASK: Compare these German words and explain their differences for a Persian-speaking learner. WORDS: ${words.join(', ')}`
}
