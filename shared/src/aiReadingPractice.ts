import { z } from 'zod'
import { CEFR_LEVELS } from './constants'

/**
 * An original, exam-style German reading passage with single-choice
 * comprehension questions. Generated on demand inside the reading room so the
 * learner never has to leave a book to practise a level.
 */

export const aiReadingQuestionSchema = z.object({
  question: z.string().trim().min(1).max(300),
  options: z.array(z.string().trim().min(1).max(200)).min(4).max(4),
  answerIndex: z.number().int().min(0).max(3),
  explanation: z.string().trim().max(600).nullable().default(null),
})
export type AiReadingQuestion = z.infer<typeof aiReadingQuestionSchema>

export const aiReadingResponseSchema = z.object({
  title: z.string().trim().min(1).max(160),
  level: z.enum(CEFR_LEVELS),
  text: z.string().trim().min(80).max(5000),
  questions: z.array(aiReadingQuestionSchema).min(3).max(8),
})
export type AiReadingResponse = z.infer<typeof aiReadingResponseSchema>

export const READING_QUESTION_COUNT = 5
export const MAX_READING_TOPIC_CHARS = 120

export const READING_SYSTEM_PROMPT = `You write original German reading practice for learners, in the style of a Goethe/telc/ÖSD reading paper.

OUTPUT
Return exactly one JSON object and nothing else:
{"title": string, "level": string, "text": string, "questions": [{"question": string, "options": [string, string, string, string], "answerIndex": number, "explanation": string|null}]}
The last character must be "}". No markdown, no prose, no extra fields.

PASSAGE RULE
1. Write a self-contained German text at the requested CEFR level: about 120-180 words for A1/A2, 180-260 for B1, 250-350 for B2, 300-400 for C1.
2. It must read like a real exam text (article, notice, letter, report or story), not a vocabulary list. Use natural, level-appropriate German and avoid unexplained C1 structures below C1.
3. Never copy a real exam text, a real news article or a book passage. Invent names and details.
4. Set "level" to the requested level exactly.

QUESTION RULE
1. Write exactly ${READING_QUESTION_COUNT} single-choice questions in German, in the order the answers appear in the text.
2. Each question has exactly 4 plausible options. Only one is correct; the other three must be wrong for a clear textual reason.
3. "answerIndex" is 0-based and points at the correct option.
4. "explanation" is one short German sentence that quotes or points to the line that proves the answer; never reveal the answer for a wrong option only.
5. Test comprehension (main idea, detail, inference, opinion), not grammar trivia. Do not ask about the title alone.`

export function readingTaskBlock(level: string, topic: string): string {
  const theme = topic.trim()
  return `TASK: Write one original German reading passage for CEFR level ${level}${theme ? ` about this theme: ${theme}` : ' on a general everyday or exam-style theme'} and ${READING_QUESTION_COUNT} single-choice comprehension questions about it. Do not copy any existing text.`
}
