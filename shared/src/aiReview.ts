/**
 * The shape Gemini is asked to produce for text/presentation reviews (the new
 * `review_text` task) plus the salvager that keeps valid findings when single
 * entries fail. Kept in `/shared` so the worker validates the model answer
 * with the same code the web app could reuse.
 *
 * Like the word schema, the wire shape is deliberately flat (no discriminated
 * unions) because Gemini's `responseSchema` only understands plain JSON
 * Schema objects.
 */
import { z } from 'zod'
import { CEFR_LEVELS } from './constants'

/** What kind of mistake one finding is about. */
export const REVIEW_MISTAKE_CATEGORIES = [
  'grammar',
  'vocabulary',
  'spelling',
  'style',
  'idiom',
] as const
export type ReviewMistakeCategory = (typeof REVIEW_MISTAKE_CATEGORIES)[number]

export const REVIEW_SEVERITIES = ['minor', 'medium', 'major'] as const
export type ReviewSeverity = (typeof REVIEW_SEVERITIES)[number]

/** MIME types Gemini documents for inline image input. */
export const REVIEW_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
] as const
export type ReviewImageMimeType = (typeof REVIEW_IMAGE_MIME_TYPES)[number]

/** Base64 payload cap: ~1.1 MB of image bytes after the ~33% inflation. */
export const MAX_REVIEW_IMAGE_CHARS = 1_500_000
/** Review input text cap: long enough for an exam essay, short enough to answer. */
export const MAX_REVIEW_TEXT_CHARS = 4000
/** Findings cap: the model lists the most important ones first. */
export const MAX_REVIEW_ISSUES = 40
/** Section cap, mirrored by the salvager: a larger answer cannot be saved. */
export const MAX_REVIEW_SECTIONS = 8

/** A photo downscaled in the browser, sent inline with the review request. */
export const aiImageSchema = z.object({
  mimeType: z.enum(REVIEW_IMAGE_MIME_TYPES),
  data: z.string().min(1).max(MAX_REVIEW_IMAGE_CHARS),
})
export type AiImage = z.infer<typeof aiImageSchema>

export const aiReviewIssueSchema = z.object({
  category: z.enum(REVIEW_MISTAKE_CATEGORIES),
  original: z.string().min(1).max(300),
  suggestion: z.string().min(1).max(300),
  explanation: z.string().min(1).max(600),
  severity: z.enum(REVIEW_SEVERITIES),
})
export type AiReviewIssue = z.infer<typeof aiReviewIssueSchema>

export const aiReviewSectionSchema = z.object({
  kind: z.enum(REVIEW_MISTAKE_CATEGORIES),
  comment: z.string().min(1).max(600),
  cefr: z.enum(CEFR_LEVELS).nullable().default(null),
})
export type AiReviewSection = z.infer<typeof aiReviewSectionSchema>

export const aiReviewGradeSchema = z.object({
  /** 0-100 overall score, calibrated to the requested target level. */
  score: z.number().int().min(0).max(100),
  /** German exam grade: 1 (sehr gut) to 6 (ungenügend). */
  examGrade: z.number().int().min(1).max(6),
  /** The level the performance corresponds to, or null when it cannot be judged. */
  cefr: z.string().max(8).nullable().default(null),
  /** One or two sentences, in German, like an examiner's verdict. */
  verdict: z.string().min(1).max(300),
})
export type AiReviewGrade = z.infer<typeof aiReviewGradeSchema>

export const aiReviewResponseSchema = z.object({
  correctedText: z.string().min(1).max(8000),
  summary: z.string().min(1).max(600),
  grade: aiReviewGradeSchema,
  sections: z.array(aiReviewSectionSchema).max(MAX_REVIEW_SECTIONS),
  issues: z.array(aiReviewIssueSchema).max(MAX_REVIEW_ISSUES),
})
export type AiReviewResponse = z.infer<typeof aiReviewResponseSchema>

/**
 * One review finding that failed validation while its siblings passed.
 * Mirrors `aiInvalidWordSchema` so the UI can report positions, not mysteries.
 */
export const aiReviewInvalidSchema = z.object({
  index: z.number().int().min(0).max(200),
  category: z.string().max(40).nullable(),
  message: z.string().min(1).max(300),
})
export type AiReviewInvalid = z.infer<typeof aiReviewInvalidSchema>

/** Loose container check: every finding is validated on its own below. */
const aiReviewLooseSchema = z.object({
  correctedText: z.string(),
  summary: z.string(),
  grade: z.unknown(),
  sections: z.array(z.unknown()).optional(),
  issues: z.array(z.unknown()).optional(),
})

/**
 * Validates a model review answer. The grade, corrected text and summary must
 * be intact (without them the review is useless); individual sections and
 * findings are salvaged one by one and reported with their positions.
 * Returns null when the payload is not a review at all.
 */
export function salvageReview(raw: unknown): {
  review: AiReviewResponse
  invalid: AiReviewInvalid[]
} | null {
  const loose = aiReviewLooseSchema.safeParse(raw)
  if (!loose.success) return null
  const grade = aiReviewGradeSchema.safeParse(loose.data.grade)
  if (!grade.success) return null
  if (loose.data.correctedText.trim().length === 0 || loose.data.summary.trim().length === 0) {
    return null
  }

  const invalid: AiReviewInvalid[] = []
  const sections: AiReviewSection[] = []
  for (const [index, entry] of (loose.data.sections ?? [])
    .slice(0, MAX_REVIEW_SECTIONS)
    .entries()) {
    const parsed = aiReviewSectionSchema.safeParse(entry)
    if (parsed.success) {
      sections.push(parsed.data)
      continue
    }
    invalid.push({
      index,
      category: categoryOf(entry),
      message:
        parsed.error.issues[0]?.message.slice(0, 300) ?? 'This section failed validation.',
    })
  }

  const issues: AiReviewIssue[] = []
  for (const [index, entry] of (loose.data.issues ?? [])
    .slice(0, MAX_REVIEW_ISSUES)
    .entries()) {
    const parsed = aiReviewIssueSchema.safeParse(entry)
    if (parsed.success) {
      issues.push(parsed.data)
      continue
    }
    invalid.push({
      index,
      category: categoryOf(entry),
      message:
        parsed.error.issues[0]?.message.slice(0, 300) ?? 'This finding failed validation.',
    })
  }

  return {
    review: {
      correctedText: loose.data.correctedText,
      summary: loose.data.summary,
      grade: grade.data,
      sections,
      issues,
    },
    invalid,
  }
}

function categoryOf(entry: unknown): string | null {
  if (typeof entry !== 'object' || entry === null) return null
  const value = (entry as Record<string, unknown>)['category'] ??
    (entry as Record<string, unknown>)['kind']
  return typeof value === 'string' ? value.slice(0, 40) : null
}
