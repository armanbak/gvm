import { z } from 'zod'
import { CEFR_LEVELS } from './constants'

/**
 * A Schreiben exam prompt: the Thema, the situation and the numbered tasks a
 * learner would find on the paper. Generated per level inside Text Check so the
 * timer and the review both have a realistic exam frame.
 */

export const aiWritingTaskSchema = z.object({
  instruction: z.string().trim().min(1).max(400),
  points: z.number().int().min(0).max(100).nullable().default(null),
})
export type AiWritingTask = z.infer<typeof aiWritingTaskSchema>

export const aiWritingPromptSchema = z.object({
  topic: z.string().trim().min(1).max(200),
  situation: z.string().trim().min(1).max(1200),
  tasks: z.array(aiWritingTaskSchema).min(1).max(5),
  minWords: z.number().int().min(20).max(500),
  minutes: z.number().int().min(5).max(120),
})
export type AiWritingPrompt = z.infer<typeof aiWritingPromptSchema>

export const WRITING_SYSTEM_PROMPT = `You write original Schreiben prompts in the style of Goethe/telc/ÖSD exams for Persian-speaking learners of German.

OUTPUT
Return exactly one JSON object and nothing else:
{"topic": string, "situation": string, "tasks": [{"instruction": string, "points": number|null}], "minWords": number, "minutes": number}
The last character must be "}". No markdown, no prose, no extra fields.

PROMPT RULE
1. Invent a realistic situation at the requested CEFR level (A1/A2: short message or form; B1: informal/formal letter, email or forum post; B2/C1: argumentative letter, article or report).
2. Write "situation" in simple German: who writes to whom, why, and what has happened. 2-4 sentences.
3. Write 1-3 numbered "tasks" in German. Each instruction is one sentence (for example "Beschreibe deine Erfahrung." or "Begründe deine Meinung."). Add points only when the real exam format uses them, otherwise null.
4. "minWords" must fit the level (A1 about 30, A2 about 60, B1 about 80, B2 about 150, C1 about 200).
5. "minutes" is a realistic writing time for that level (A1/A2 15-20, B1 30, B2 45, C1 60).
6. Never copy a real exam paper. Use a fresh, concrete everyday or exam theme.`

export function writingTaskBlock(level: string, topic: string): string {
  const theme = topic.trim()
  return `TASK: Write one original Schreiben exam prompt for CEFR level ${level}${theme ? ` about this theme: ${theme}` : ''}. Include the situation and 1-3 numbered tasks in German.`
}

export const WRITING_LEVELS = CEFR_LEVELS
