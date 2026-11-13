/**
 * The shape Gemini is asked to produce for spoken exam practice: a faithful
 * transcript of the recording plus Goethe/ÖSD-style feedback on the content,
 * structure, vocabulary, grammar, pronunciation and fluency.
 *
 * Kept in `/shared` so the worker validates the model answer with the same code
 * the web app uses for its types. Like the other wire schemas, the shape is
 * deliberately flat: Gemini's `responseSchema` only understands plain JSON
 * Schema.
 */
import { z } from 'zod'
import { aiReviewGradeSchema, REVIEW_SEVERITIES } from './aiReview'
import { CEFR_LEVELS } from './constants'

/** Two kinds of speaking practice share one endpoint and one answer shape. */
export const SPEECH_MODES = ['presentation', 'pronunciation'] as const
export type SpeechMode = (typeof SPEECH_MODES)[number]

/** MIME types Gemini documents for inline audio input. */
export const SPEECH_AUDIO_MIME_TYPES = [
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/mpeg',
  'audio/wav',
] as const
export type SpeechAudioMimeType = (typeof SPEECH_AUDIO_MIME_TYPES)[number]

/**
 * Base64 payload cap. The worker caps the whole request at 4.5 MB; 2 M base64
 * characters is about 1.5 MB of audio, comfortably 6+ minutes of Opus and well
 * inside Gemini's inline limit.
 */
export const MAX_SPEECH_AUDIO_CHARS = 2_000_000
/** Recordings shorter than this are almost certainly a mis-tap. */
export const MIN_SPEECH_SECONDS = 2
/** A presentation task is 2-4 minutes; five minutes is a safe upper bound. */
export const MAX_SPEECH_SECONDS = 300
/** The sentence a learner reads in pronunciation mode. */
export const MAX_SPEECH_TARGET_CHARS = 600

/** A browser recording, sent inline with the review request. */
export const aiAudioSchema = z.object({
  mimeType: z.enum(SPEECH_AUDIO_MIME_TYPES),
  data: z.string().min(1).max(MAX_SPEECH_AUDIO_CHARS),
  /** Recorded length, when the browser knows it. Advisory only. */
  durationSeconds: z.number().min(1).max(MAX_SPEECH_SECONDS).optional(),
})
export type AiAudio = z.infer<typeof aiAudioSchema>

/** The six criteria a speaking examiner comments on. */
export const SPEECH_CATEGORIES = [
  'task',
  'structure',
  'vocabulary',
  'grammar',
  'pronunciation',
  'fluency',
] as const
export type SpeechCategory = (typeof SPEECH_CATEGORIES)[number]

export const SPEECH_CATEGORY_LABELS: Record<SpeechCategory, string> = {
  task: 'Aufgabenbewältigung',
  structure: 'Kohärenz',
  vocabulary: 'Wortschatz',
  grammar: 'Grammatik',
  pronunciation: 'Aussprache',
  fluency: 'Flüssigkeit',
}

/** Findings cap: the examiner lists the most important ones first. */
export const MAX_SPEECH_ISSUES = 40
/** One comment per criterion is enough. */
export const MAX_SPEECH_SECTIONS = 6
/** Follow-up questions an examiner could ask after a presentation. */
export const MAX_SPEECH_FOLLOW_UPS = 6

export const aiSpeechIssueSchema = z.object({
  category: z.enum(SPEECH_CATEGORIES),
  /** What the examiner heard, quoted from the transcript. */
  heard: z.string().min(1).max(300),
  /** The corrected or better version. */
  suggestion: z.string().min(1).max(300),
  explanation: z.string().min(1).max(600),
  severity: z.enum(REVIEW_SEVERITIES),
})
export type AiSpeechIssue = z.infer<typeof aiSpeechIssueSchema>

export const aiSpeechSectionSchema = z.object({
  kind: z.enum(SPEECH_CATEGORIES),
  comment: z.string().min(1).max(600),
  cefr: z.enum(CEFR_LEVELS).nullable().default(null),
})
export type AiSpeechSection = z.infer<typeof aiSpeechSectionSchema>

export const aiSpeechResponseSchema = z.object({
  /** A faithful transcript, including slips and fillers — never silently fixed. */
  transcript: z.string().min(1).max(12000),
  summary: z.string().min(1).max(600),
  grade: aiReviewGradeSchema,
  sections: z.array(aiSpeechSectionSchema).max(MAX_SPEECH_SECTIONS),
  issues: z.array(aiSpeechIssueSchema).max(MAX_SPEECH_ISSUES),
  /** German questions an examiner could ask next; empty for read-aloud mode. */
  followUps: z.array(z.string().trim().min(1).max(300)).max(MAX_SPEECH_FOLLOW_UPS).default([]),
})
export type AiSpeechResponse = z.infer<typeof aiSpeechResponseSchema>

/** One finding that failed validation while its siblings passed. */
export const aiSpeechInvalidSchema = z.object({
  index: z.number().int().min(0).max(200),
  category: z.string().max(40).nullable(),
  message: z.string().min(1).max(300),
})
export type AiSpeechInvalid = z.infer<typeof aiSpeechInvalidSchema>

/** Loose container check: every finding is validated on its own below. */
const aiSpeechLooseSchema = z.object({
  transcript: z.string(),
  summary: z.string(),
  grade: z.unknown(),
  sections: z.array(z.unknown()).optional(),
  issues: z.array(z.unknown()).optional(),
  followUps: z.array(z.unknown()).optional(),
})

/**
 * Validates a model answer for spoken practice. The transcript, grade and
 * summary must be intact (without them the feedback is useless); individual
 * sections and findings are salvaged one by one and reported with positions.
 * Returns null when the payload is not a speech answer at all.
 */
export function salvageSpeech(raw: unknown): {
  speech: AiSpeechResponse
  invalid: AiSpeechInvalid[]
} | null {
  const loose = aiSpeechLooseSchema.safeParse(raw)
  if (!loose.success) return null
  const grade = aiReviewGradeSchema.safeParse(loose.data.grade)
  if (!grade.success) return null
  if (loose.data.transcript.trim().length === 0 || loose.data.summary.trim().length === 0) {
    return null
  }

  const invalid: AiSpeechInvalid[] = []

  const sections: AiSpeechSection[] = []
  for (const [index, entry] of (loose.data.sections ?? [])
    .slice(0, MAX_SPEECH_SECTIONS)
    .entries()) {
    const parsed = aiSpeechSectionSchema.safeParse(entry)
    if (parsed.success) {
      sections.push(parsed.data)
      continue
    }
    invalid.push({
      index,
      category: categoryOf(entry),
      message: parsed.error.issues[0]?.message.slice(0, 300) ?? 'This section failed validation.',
    })
  }

  const issues: AiSpeechIssue[] = []
  for (const [index, entry] of (loose.data.issues ?? []).slice(0, MAX_SPEECH_ISSUES).entries()) {
    const parsed = aiSpeechIssueSchema.safeParse(entry)
    if (parsed.success) {
      issues.push(parsed.data)
      continue
    }
    invalid.push({
      index,
      category: categoryOf(entry),
      message: parsed.error.issues[0]?.message.slice(0, 300) ?? 'This finding failed validation.',
    })
  }

  // Follow-ups are optional suggestions, not graded findings: keep the strings
  // and drop anything malformed instead of failing the whole answer.
  const followUps = (loose.data.followUps ?? [])
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0 && entry.length <= 300)
    .slice(0, MAX_SPEECH_FOLLOW_UPS)

  return {
    speech: {
      transcript: loose.data.transcript,
      summary: loose.data.summary,
      grade: grade.data,
      sections,
      issues,
      followUps,
    },
    invalid,
  }
}

function categoryOf(entry: unknown): string | null {
  if (typeof entry !== 'object' || entry === null) return null
  const value =
    (entry as Record<string, unknown>)['category'] ?? (entry as Record<string, unknown>)['kind']
  return typeof value === 'string' ? value.slice(0, 40) : null
}
