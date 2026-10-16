/**
 * The shape Gemini is asked to produce for grammar explanations (the
 * `explain_grammar` task) plus the salvager that keeps valid sections when
 * single quiz entries fail. Kept in `/shared` so the worker validates the
 * model answer with the same code the web app renders.
 *
 * Like the review schema, the wire shape is deliberately flat (no
 * discriminated unions) because Gemini's `responseSchema` only understands
 * plain JSON Schema objects.
 */
import { z } from 'zod'
import { CEFR_LEVELS } from './constants'

/** Input caps: a grammar topic is short, like a Lab lemma. */
export const MAX_GRAMMAR_TOPIC_CHARS = 120
/** Quiz cap: enough for practice, short enough to answer reliably. */
export const MAX_GRAMMAR_QUIZ_QUESTIONS = 8
/** Example cap, mirrored by the salvager: a larger answer cannot be saved. */
export const MAX_GRAMMAR_EXAMPLES = 10

export const GRAMMAR_QUIZ_KINDS = ['single-choice', 'gap-fill'] as const
export type GrammarQuizKind = (typeof GRAMMAR_QUIZ_KINDS)[number]

export const aiGrammarExampleSchema = z.object({
  de: z.string().min(1).max(300),
  note: z.string().max(300).nullable().default(null),
})
export type AiGrammarExample = z.infer<typeof aiGrammarExampleSchema>

export const aiGrammarCompareSchema = z.object({
  topic: z.string().min(1).max(120),
  difference: z.string().min(1).max(600),
  exampleDe: z.string().min(1).max(300),
  exampleContrastDe: z.string().min(1).max(300),
})
export type AiGrammarCompare = z.infer<typeof aiGrammarCompareSchema>

/**
 * One quiz question. `single-choice` carries 4 options with the correct
 * answer as an index; `gap-fill` carries a sentence with "___" and the
 * expected fill. The kind stays a plain string field so Gemini never emits
 * a discriminated union.
 */
export const aiGrammarQuizSchema = z
  .object({
    kind: z.enum(GRAMMAR_QUIZ_KINDS),
    question: z.string().min(1).max(400),
    options: z.array(z.string().min(1).max(200)).max(6).default([]),
    answer: z.string().min(1).max(200),
    answerIndex: z.number().int().min(0).max(5).nullable().default(null),
    explanation: z.string().min(1).max(600),
  })
  .superRefine((value, ctx) => {
    if (value.kind === 'single-choice') {
      if (value.options.length < 2 || value.options.length > 6) {
        ctx.addIssue({
          code: 'custom',
          path: ['options'],
          message: 'Single-choice questions need 2 to 6 options.',
        })
      }
      if (value.answerIndex === null || value.answerIndex >= value.options.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['answerIndex'],
          message: 'Single-choice questions need a valid answerIndex.',
        })
      }
    }
  })
export type AiGrammarQuiz = z.infer<typeof aiGrammarQuizSchema>

export const aiGrammarResponseSchema = z.object({
  title: z.string().min(1).max(120),
  level: z.enum(CEFR_LEVELS),
  explanationSimple: z.string().min(1).max(2000),
  formation: z.array(z.string().min(1).max(300)).max(10).default([]),
  usage: z.array(z.string().min(1).max(300)).max(10).default([]),
  examples: z.array(aiGrammarExampleSchema).min(2).max(MAX_GRAMMAR_EXAMPLES),
  compare: z.array(aiGrammarCompareSchema).max(5).default([]),
  pitfalls: z.array(z.string().min(1).max(300)).max(8).default([]),
  quiz: z.array(aiGrammarQuizSchema).max(MAX_GRAMMAR_QUIZ_QUESTIONS).default([]),
})
export type AiGrammarResponse = z.infer<typeof aiGrammarResponseSchema>

/**
 * One quiz question that failed validation while its siblings passed.
 * Mirrors `aiReviewInvalidSchema` so the UI can report positions.
 */
export const aiGrammarInvalidSchema = z.object({
  index: z.number().int().min(0).max(200),
  message: z.string().min(1).max(300),
})
export type AiGrammarInvalid = z.infer<typeof aiGrammarInvalidSchema>

/** One saved grammar explanation: the topic plus the full AI answer as JSON. */
export const savedGrammarSchema = z.object({
  id: z.string().min(1).max(64),
  topic: z.string().min(1).max(MAX_GRAMMAR_TOPIC_CHARS),
  level: z.enum(CEFR_LEVELS),
  explanation: aiGrammarResponseSchema,
  createdAt: z.string().min(1).max(64),
  updatedAt: z.string().min(1).max(64),
})
export type SavedGrammar = z.infer<typeof savedGrammarSchema>

export const saveGrammarInputSchema = z.object({
  topic: z.string().trim().min(1).max(MAX_GRAMMAR_TOPIC_CHARS),
  level: z.enum(CEFR_LEVELS),
  explanation: aiGrammarResponseSchema,
})
export type SaveGrammarInput = z.infer<typeof saveGrammarInputSchema>

const aiGrammarLooseSchema = z.object({
  title: z.string(),
  level: z.unknown(),
  explanationSimple: z.string(),
  formation: z.array(z.unknown()).optional(),
  usage: z.array(z.unknown()).optional(),
  examples: z.array(z.unknown()).optional(),
  compare: z.array(z.unknown()).optional(),
  pitfalls: z.array(z.unknown()).optional(),
  quiz: z.array(z.unknown()).optional(),
})

/**
 * Validates a model grammar answer. Title, level and the simple explanation
 * must be intact (without them the answer is useless); examples, comparison
 * entries, pitfalls and quiz questions are salvaged one by one and reported
 * with their positions. Returns null when the payload is not a grammar
 * answer at all.
 */
export function salvageGrammar(raw: unknown): {
  grammar: AiGrammarResponse
  invalid: AiGrammarInvalid[]
} | null {
  const loose = aiGrammarLooseSchema.safeParse(raw)
  if (!loose.success) return null
  if (loose.data.title.trim().length === 0) return null
  if (loose.data.explanationSimple.trim().length === 0) return null
  const level = typeof loose.data.level === 'string'
    ? loose.data.level.trim().toUpperCase()
    : ''
  if (!(CEFR_LEVELS as readonly string[]).includes(level)) return null

  const invalid: AiGrammarInvalid[] = []
  const strings = (entries: unknown[] | undefined): string[] => {
    const out: string[] = []
    for (const entry of entries ?? []) {
      if (typeof entry === 'string' && entry.trim().length > 0) out.push(entry.slice(0, 300))
    }
    return out
  }

  const examples: AiGrammarExample[] = []
  for (const [index, entry] of (loose.data.examples ?? [])
    .slice(0, MAX_GRAMMAR_EXAMPLES)
    .entries()) {
    const parsed = aiGrammarExampleSchema.safeParse(entry)
    if (parsed.success) {
      examples.push(parsed.data)
      continue
    }
    invalid.push({
      index,
      message:
        parsed.error.issues[0]?.message.slice(0, 300) ?? 'This example failed validation.',
    })
  }
  if (examples.length < 2) return null

  const compare: AiGrammarCompare[] = []
  for (const [index, entry] of (loose.data.compare ?? []).entries()) {
    const parsed = aiGrammarCompareSchema.safeParse(entry)
    if (parsed.success) {
      compare.push(parsed.data)
      continue
    }
    invalid.push({
      index,
      message:
        parsed.error.issues[0]?.message.slice(0, 300) ?? 'This comparison failed validation.',
    })
  }

  const quiz: AiGrammarQuiz[] = []
  for (const [index, entry] of (loose.data.quiz ?? [])
    .slice(0, MAX_GRAMMAR_QUIZ_QUESTIONS)
    .entries()) {
    const parsed = aiGrammarQuizSchema.safeParse(entry)
    if (parsed.success) {
      quiz.push(parsed.data)
      continue
    }
    invalid.push({
      index,
      message:
        parsed.error.issues[0]?.message.slice(0, 300) ?? 'This quiz question failed validation.',
    })
  }

  return {
    grammar: {
      title: loose.data.title.slice(0, 120),
      level: level as AiGrammarResponse['level'],
      explanationSimple: loose.data.explanationSimple.slice(0, 2000),
      formation: strings(loose.data.formation).slice(0, 10),
      usage: strings(loose.data.usage).slice(0, 10),
      examples,
      compare: compare.slice(0, 5),
      pitfalls: strings(loose.data.pitfalls).slice(0, 8),
      quiz,
    },
    invalid,
  }
}
