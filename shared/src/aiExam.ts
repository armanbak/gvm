/**
 * Exam preparation for Goethe-Institut and ÖSD learners. The model produces a
 * theme guide first, then original practice questions for one theme. Everything
 * is stored as JSON next to the saved guide/pack, like the grammar tutor, so a
 * reopened preparation never costs another AI call.
 *
 * The guide is explicitly practice material, not an official exam list; the
 * prompt and the UI both say so.
 */
import { z } from 'zod'

export const EXAM_PROVIDERS = ['goethe', 'osd'] as const
export type ExamProvider = (typeof EXAM_PROVIDERS)[number]

export const EXAM_PROVIDER_LABELS: Record<ExamProvider, string> = {
  goethe: 'Goethe-Institut',
  osd: 'ÖSD',
}

export const EXAM_LEVELS = ['A2', 'B1', 'B2', 'C1'] as const
export type ExamLevel = (typeof EXAM_LEVELS)[number]

export const EXAM_MODULES = ['lesen', 'hoeren', 'schreiben', 'sprechen', 'wortschatz'] as const
export type ExamModule = (typeof EXAM_MODULES)[number]

export const EXAM_MODULE_LABELS: Record<ExamModule, string> = {
  lesen: 'Lesen',
  hoeren: 'Hören',
  schreiben: 'Schreiben',
  sprechen: 'Sprechen',
  wortschatz: 'Wortschatz',
}

export const EXAM_QUESTION_KINDS = ['single-choice', 'gap-fill', 'short-answer'] as const
export type ExamQuestionKind = (typeof EXAM_QUESTION_KINDS)[number]

export const MAX_EXAM_THEMES = 12
export const MAX_EXAM_QUESTIONS = 12
export const MAX_EXAM_THEME_CHARS = 120
export const MAX_EXAM_INTRO_CHARS = 1600
export const MAX_EXAM_SUMMARY_CHARS = 1200
export const MAX_EXAM_VOCAB = 20
export const MAX_EXAM_TASKS = 6
export const MAX_EXAM_REDEMITTEL = 10

export const aiExamVocabSchema = z.object({
  de: z.string().trim().min(1).max(120),
  fa: z.string().trim().min(1).max(200),
})
export type AiExamVocab = z.infer<typeof aiExamVocabSchema>

export const aiExamTaskSchema = z.object({
  module: z.enum(EXAM_MODULES),
  task: z.string().trim().min(1).max(400),
  tip: z.string().trim().max(400).nullable().default(null),
})
export type AiExamTask = z.infer<typeof aiExamTaskSchema>

export const aiExamThemeSchema = z.object({
  title: z.string().trim().min(1).max(MAX_EXAM_THEME_CHARS),
  titleFa: z.string().trim().min(1).max(MAX_EXAM_THEME_CHARS),
  summaryDe: z.string().trim().min(1).max(MAX_EXAM_SUMMARY_CHARS),
  summaryFa: z.string().trim().min(1).max(MAX_EXAM_SUMMARY_CHARS),
  whyItMatters: z.string().trim().min(1).max(600),
  subtopics: z.array(z.string().trim().min(1).max(120)).max(12).default([]),
  typicalTasks: z.array(aiExamTaskSchema).max(MAX_EXAM_TASKS).default([]),
  keyVocabulary: z.array(aiExamVocabSchema).max(MAX_EXAM_VOCAB).default([]),
  redemittel: z.array(aiExamVocabSchema).max(MAX_EXAM_REDEMITTEL).default([]),
})
export type AiExamTheme = z.infer<typeof aiExamThemeSchema>

export const aiExamGuideSchema = z.object({
  title: z.string().trim().min(1).max(160),
  provider: z.enum(EXAM_PROVIDERS),
  level: z.enum(EXAM_LEVELS),
  intro: z.string().trim().min(1).max(MAX_EXAM_INTRO_CHARS),
  disclaimer: z
    .string()
    .trim()
    .min(1)
    .max(800)
    .default('Diese Themen sind Übungsmaterial, keine offizielle Prüfungsliste.'),
  themes: z.array(aiExamThemeSchema).min(1).max(MAX_EXAM_THEMES),
})
export type AiExamGuide = z.infer<typeof aiExamGuideSchema>

export const aiExamQuestionSchema = z
  .object({
    kind: z.enum(EXAM_QUESTION_KINDS),
    module: z.enum(EXAM_MODULES),
    question: z.string().trim().min(1).max(800),
    options: z.array(z.string().trim().min(1).max(240)).max(6).default([]),
    answer: z.string().trim().min(1).max(400),
    answerIndex: z.number().int().min(0).max(5).nullable().default(null),
    explanation: z.string().trim().min(1).max(800),
    modelAnswer: z.string().trim().max(1600).nullable().default(null),
    tip: z.string().trim().max(400).nullable().default(null),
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
    if (value.kind === 'gap-fill' && !value.question.includes('___')) {
      ctx.addIssue({
        code: 'custom',
        path: ['question'],
        message: 'Gap-fill questions need a ___ gap.',
      })
    }
  })
export type AiExamQuestion = z.infer<typeof aiExamQuestionSchema>

export const aiExamPackSchema = z.object({
  provider: z.enum(EXAM_PROVIDERS),
  level: z.enum(EXAM_LEVELS),
  theme: z.string().trim().min(1).max(MAX_EXAM_THEME_CHARS),
  intro: z.string().trim().min(1).max(MAX_EXAM_INTRO_CHARS),
  questions: z.array(aiExamQuestionSchema).min(1).max(MAX_EXAM_QUESTIONS),
})
export type AiExamPack = z.infer<typeof aiExamPackSchema>

export const aiExamInvalidSchema = z.object({
  index: z.number().int().min(0).max(200),
  message: z.string().min(1).max(300),
})
export type AiExamInvalid = z.infer<typeof aiExamInvalidSchema>

export const saveExamGuideInputSchema = z.object({
  guide: aiExamGuideSchema,
})
export type SaveExamGuideInput = z.infer<typeof saveExamGuideInputSchema>

export const saveExamPackInputSchema = z.object({
  guideId: z.string().max(64).nullable().optional(),
  pack: aiExamPackSchema,
})
export type SaveExamPackInput = z.infer<typeof saveExamPackInputSchema>

export interface SavedExamGuide {
  id: string
  title: string
  provider: ExamProvider
  level: ExamLevel
  guide: AiExamGuide
  createdAt: string
  updatedAt: string
}

export interface SavedExamPack {
  id: string
  guideId: string | null
  provider: ExamProvider
  level: ExamLevel
  theme: string
  pack: AiExamPack
  createdAt: string
  updatedAt: string
}

const guideLooseSchema = z.object({
  title: z.string(),
  provider: z.unknown(),
  level: z.unknown(),
  intro: z.string(),
  disclaimer: z.string().optional(),
  themes: z.array(z.unknown()).optional(),
})

const packLooseSchema = z.object({
  provider: z.unknown(),
  level: z.unknown(),
  theme: z.string(),
  intro: z.string(),
  questions: z.array(z.unknown()).optional(),
})

function providerOf(value: unknown): ExamProvider | null {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return (EXAM_PROVIDERS as readonly string[]).includes(text) ? (text as ExamProvider) : null
}

function levelOf(value: unknown): ExamLevel | null {
  const text = typeof value === 'string' ? value.trim().toUpperCase() : ''
  return (EXAM_LEVELS as readonly string[]).includes(text) ? (text as ExamLevel) : null
}

/** Keeps every valid theme when one sibling fails, reporting each position. */
export function salvageExamGuide(raw: unknown): {
  guide: AiExamGuide
  invalid: AiExamInvalid[]
} | null {
  const loose = guideLooseSchema.safeParse(raw)
  if (!loose.success) return null
  const provider = providerOf(loose.data.provider)
  const level = levelOf(loose.data.level)
  if (!provider || !level) return null
  if (!loose.data.title.trim() || !loose.data.intro.trim()) return null

  const themes: AiExamTheme[] = []
  const invalid: AiExamInvalid[] = []
  for (const [index, entry] of (loose.data.themes ?? [])
    .slice(0, MAX_EXAM_THEMES)
    .entries()) {
    const parsed = aiExamThemeSchema.safeParse(entry)
    if (parsed.success) {
      themes.push(parsed.data)
      continue
    }
    invalid.push({
      index,
      message: parsed.error.issues[0]?.message.slice(0, 300) ?? 'This theme failed validation.',
    })
  }
  if (themes.length === 0) return null

  return {
    guide: {
      title: loose.data.title.slice(0, 160),
      provider,
      level,
      intro: loose.data.intro.slice(0, MAX_EXAM_INTRO_CHARS),
      disclaimer:
        loose.data.disclaimer?.trim().slice(0, 800) ||
        'Diese Themen sind Übungsmaterial, keine offizielle Prüfungsliste.',
      themes,
    },
    invalid,
  }
}

/** Keeps every valid question when one sibling fails. */
export function salvageExamPack(raw: unknown): {
  pack: AiExamPack
  invalid: AiExamInvalid[]
} | null {
  const loose = packLooseSchema.safeParse(raw)
  if (!loose.success) return null
  const provider = providerOf(loose.data.provider)
  const level = levelOf(loose.data.level)
  if (!provider || !level) return null
  if (!loose.data.theme.trim() || !loose.data.intro.trim()) return null

  const questions: AiExamQuestion[] = []
  const invalid: AiExamInvalid[] = []
  for (const [index, entry] of (loose.data.questions ?? [])
    .slice(0, MAX_EXAM_QUESTIONS)
    .entries()) {
    const parsed = aiExamQuestionSchema.safeParse(entry)
    if (parsed.success) {
      questions.push(parsed.data)
      continue
    }
    invalid.push({
      index,
      message:
        parsed.error.issues[0]?.message.slice(0, 300) ?? 'This question failed validation.',
    })
  }
  if (questions.length === 0) return null

  return {
    pack: {
      provider,
      level,
      theme: loose.data.theme.slice(0, MAX_EXAM_THEME_CHARS),
      intro: loose.data.intro.slice(0, MAX_EXAM_INTRO_CHARS),
      questions,
    },
    invalid,
  }
}
