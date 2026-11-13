import { z } from 'zod'

/**
 * A Sprechen presentation prompt: the Thema, a short exam-style situation and
 * the aspects the learner should cover, generated per level inside Speaking
 * practice so the countdown and the recording share one realistic exam frame.
 */

export const aiSpeakingPromptSchema = z.object({
  topic: z.string().trim().min(1).max(120),
  situation: z.string().trim().min(1).max(1200),
  points: z.array(z.string().trim().min(1).max(300)).min(2).max(5),
  minutes: z.number().int().min(1).max(15),
})
export type AiSpeakingPrompt = z.infer<typeof aiSpeakingPromptSchema>

export const SPEAKING_SYSTEM_PROMPT = `You write original Sprechen presentation prompts in the style of Goethe/telc/ÖSD exams for Persian-speaking learners of German.

OUTPUT
Return exactly one JSON object and nothing else:
{"topic": string, "situation": string, "points": [string], "minutes": number}
The last character must be "}". No markdown, no prose, no extra fields.

PROMPT RULE
1. Invent a realistic presentation task at the requested CEFR level (A1/A2: a short talk about yourself or everyday life; B1: a 2-4 minute presentation with a clear structure; B2/C1: a longer talk that argues a position or compares developments).
2. Write "situation" in simple German: what the examiner asks the learner to present and why. 1-3 sentences.
3. Write 3-5 short German "points" (Aspekte) that tell the learner what to cover, for example "Beschreibe deine eigenen Erfahrungen." or "Vergleiche die Situation mit deinem Heimatland." They must fit this exact topic, not a generic presentation.
4. "minutes" is a realistic speaking time for that level (A1 1-2, A2 2, B1 3, B2 4, C1 5).
5. Never copy a real exam paper. Use a fresh, concrete everyday or exam theme.`

export function speakingTaskBlock(level: string, topic: string): string {
  const theme = topic.trim()
  return `TASK: Write one original Sprechen presentation prompt for CEFR level ${level}${theme ? ` about this theme: ${theme}` : ''}. Include a short situation, 3-5 aspects to cover and a realistic speaking time.`
}
