/**
 * The shape Gemini is asked to produce (section 8) and the converters that turn a
 * validated AI answer into a normal `Word`. Kept in `/shared` so the worker can
 * validate the model answer and the web app can show the same errors on review.
 *
 * The wire schema is deliberately flat (no discriminated union) because Gemini's
 * `responseSchema` only understands plain JSON Schema objects; strictness lives in
 * the per-type refinements that run during `parse`.
 */
import { z } from 'zod'
import {
  ARTICLES,
  AUXILIARIES,
  CEFR_LEVELS,
  type CefrLevel,
  PREPOSITION_CASES,
  REGISTERS,
  WORD_TYPES,
} from './constants'
import { type Word, wordSchema } from './schemas'

export const aiExampleSchema = z.object({
  de: z.string().min(1).max(300),
})

export const aiMeaningSchema = z.object({
  isMain: z.boolean(),
  persian: z.string().min(1).max(300),
  persianNote: z.string().max(600).nullable().default(null),
  germanExplanation: z.string().min(1).max(600),
  preposition: z.string().max(30).nullable().default(null),
  prepositionCase: z.enum(PREPOSITION_CASES).nullable().default(null),
  examples: z.array(aiExampleSchema).min(2).max(8),
})

/** Every type-specific field in one flat object; refinements decide what a type must supply. */
export const aiDetailsSchema = z.object({
  article: z.enum(ARTICLES).nullable().default(null),
  plural: z.string().max(80).nullable().default(null),
  genitive: z.string().max(80).nullable().default(null),
  mainVerb: z.string().max(80).nullable().default(null),
  praeteritum: z.string().max(80).nullable().default(null),
  partizipPerfekt: z.string().max(80).nullable().default(null),
  auxiliary: z.enum(AUXILIARIES).nullable().default(null),
  isReflexive: z.boolean().nullable().default(null),
  reflexiveCase: z.enum(PREPOSITION_CASES).nullable().default(null),
  isSeparable: z.boolean().nullable().default(null),
  comparative: z.string().max(80).nullable().default(null),
  superlative: z.string().max(80).nullable().default(null),
  opposite: z.string().max(80).nullable().default(null),
  register: z.enum(REGISTERS).nullable().default(null),
  usageNote: z.string().max(300).nullable().default(null),
})
export type AiDetails = z.infer<typeof aiDetailsSchema>

const missing = (v: unknown): boolean => v === null || v === undefined || v === ''

const aiWordBase = z.object({
  lemma: z.string().min(1).max(120),
  type: z.enum(WORD_TYPES),
  cefrLevel: z.string().max(8).nullable().default(null),
  details: aiDetailsSchema.prefault({}),
  meanings: z.array(aiMeaningSchema).min(1).max(6),
  needsReview: z.boolean().default(false),
  reviewNote: z.string().max(600).nullable().default(null),
})

/** Per-type field rules + the "exactly one main meaning" rule. */
const refineAiWord = (w: z.infer<typeof aiWordBase>, ctx: z.RefinementCtx): void => {
  const d = w.details
  const issue = (key: string, message: string) =>
    ctx.addIssue({ code: 'custom', path: ['details', key], message })
  if (w.type === 'noun') {
    if (missing(d.article)) issue('article', 'A noun needs an article (der/die/das).')
    if (missing(d.plural)) issue('plural', 'A noun needs a plural form.')
  }
  if (w.type === 'verb') {
    if (missing(d.mainVerb)) issue('mainVerb', 'A verb needs its main verb.')
    if (missing(d.praeteritum)) issue('praeteritum', 'A verb needs its Präteritum.')
    if (missing(d.partizipPerfekt)) issue('partizipPerfekt', 'A verb needs its Partizip II.')
    if (missing(d.auxiliary)) issue('auxiliary', 'A verb needs an auxiliary (haben/sein).')
  }
  if (w.type === 'adjective') {
    if (missing(d.comparative)) issue('comparative', 'An adjective needs a comparative form.')
    if (missing(d.superlative)) issue('superlative', 'An adjective needs a superlative form.')
  }
  if (w.type === 'phrase' || w.type === 'adverb' || w.type === 'other') {
    if (missing(d.register)) issue('register', 'This type needs a register.')
  }
  if (w.meanings.filter((m) => m.isMain).length !== 1) {
    ctx.addIssue({
      code: 'custom',
      path: ['meanings'],
      message: 'Exactly one meaning must be marked as the main meaning.',
    })
  }
  w.meanings.forEach((m, i) => {
    if (m.examples.length < 2) {
      ctx.addIssue({
        code: 'custom',
        path: ['meanings', i, 'examples'],
        message: 'Every meaning needs at least 2 examples.',
      })
    }
  })
}

export const aiWordSchema = aiWordBase.superRefine(refineAiWord)
export const aiResponseSchema = z.object({ words: z.array(aiWordSchema).max(20) })
export type AiResponse = z.infer<typeof aiResponseSchema>
export type AiWord = z.infer<typeof aiWordSchema>

function normalizeCefr(value: string | null): CefrLevel | null {
  if (!value) return null
  const up = value.trim().toUpperCase()
  return (CEFR_LEVELS as readonly string[]).includes(up) ? (up as CefrLevel) : null
}

/** Turns one validated AI word into the app's own word representation. */
export function aiWordToWord(ai: AiWord): Word {
  return wordSchema.parse({
    lemma: ai.lemma,
    type: ai.type,
    cefrLevel: normalizeCefr(ai.cefrLevel),
    isImportant: false,
    knownStatus: 'unknown',
    notes: null,
    details: pickDetails(ai),
    meanings: ai.meanings.map((m) => ({
      persian: m.persian,
      persianNote: m.persianNote || null,
      germanExplanation: m.germanExplanation,
      preposition: m.preposition || null,
      prepositionCase: m.prepositionCase || null,
      isMain: m.isMain,
      examples: m.examples.map((e) => ({ german: e.de })),
    })),
  })
}

/** Narrows the flat AI details object down to the fields the word type owns. */
function pickDetails(ai: AiWord): Word['details'] {
  const d = ai.details
  if (ai.type === 'noun') {
    return { article: d.article ?? 'das', plural: d.plural ?? '-', genitive: d.genitive || null }
  }
  if (ai.type === 'verb') {
    return {
      mainVerb: d.mainVerb ?? ai.lemma,
      praeteritum: d.praeteritum ?? '',
      partizipPerfekt: d.partizipPerfekt ?? '',
      auxiliary: d.auxiliary ?? 'haben',
      isReflexive: d.isReflexive ?? false,
      reflexiveCase: d.reflexiveCase || null,
      isSeparable: d.isSeparable ?? false,
    }
  }
  if (ai.type === 'adjective') {
    return {
      comparative: d.comparative || null,
      superlative: d.superlative || null,
      opposite: d.opposite || null,
    }
  }
  return { register: d.register ?? 'neutral', usageNote: d.usageNote || null }
}

/** JSON Schema handed to Gemini as `responseSchema`, derived from the Zod schema. */
export function geminiResponseSchema(): Record<string, unknown> {
  const raw = z.toJSONSchema(aiResponseSchema, { io: 'input', unrepresentable: 'any' })
  return normalizeForGemini(raw) as Record<string, unknown>
}

/**
 * Gemini only accepts a subset of JSON Schema. It has no `oneOf`, ignores
 * `additionalProperties`/`default`, wants `nullable: true` instead of a
 * `type` array containing `"null"` — and rejects `anyOf` unions such as
 * `anyOf: [schema, { type: 'null' }]` (what Zod v4 emits for nullable
 * fields) with `400 INVALID_ARGUMENT: Request contains an invalid argument`.
 * NULL is not a valid Schema type, so those unions are collapsed here.
 *
 * Array count constraints (`minItems`/`maxItems`) are dropped as well: the
 * API rejects them once arrays nest three deep (words → meanings →
 * examples), even though shallower uses pass. They are only a hint to the
 * model — `aiResponseSchema` still enforces the real limits on the answer.
 */
function normalizeForGemini(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(normalizeForGemini)
  if (node === null || typeof node !== 'object') return node
  const record = node as Record<string, unknown>
  if (Array.isArray(record['anyOf'])) {
    const branches = (record['anyOf'] as unknown[]).map(normalizeForGemini)
    const rest = branches.filter((branch) => !isNullSchema(branch))
    if (branches.length - rest.length > 0 && rest.length === 1) {
      return { ...(rest[0] as Record<string, unknown>), nullable: true }
    }
    // Any other union is kept, but Gemini requires `anyOf` to stand alone.
    return { anyOf: branches }
  }
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (
      key === '$schema' ||
      key === 'additionalProperties' ||
      key === 'default' ||
      key === 'minItems' ||
      key === 'maxItems'
    )
      continue
    if (key === 'type' && Array.isArray(value)) {
      const rest = (value as string[]).filter((t) => t !== 'null')
      if ((value as string[]).includes('null') && rest.length === 1) {
        out['type'] = rest[0]
        out['nullable'] = true
        continue
      }
    }
    out[key] = normalizeForGemini(value)
  }
  return out
}

/** `{ type: 'null' }` is not a valid Gemini Schema type; nullability is `nullable: true`. */
function isNullSchema(node: unknown): boolean {
  if (typeof node !== 'object' || node === null || Array.isArray(node)) return false
  const record = node as Record<string, unknown>
  return Object.keys(record).length === 1 && record['type'] === 'null'
}

export const AI_TASKS = [
  'generate',
  'regenerate',
  'meaning_for_selection',
  'derive_noun_from_verb',
  'derive_verb_from_noun',
  'translate_from_persian',
  'verify',
] as const
export type AiTaskName = (typeof AI_TASKS)[number]

/**
 * What the browser may ask the worker to run. Each task declares the fields it
 * needs, so an empty `POST /api/ai` fails here rather than in the model.
 */
export const aiRequestSchema = z
  .object({
    task: z.enum(AI_TASKS),
    model: z.string().max(80).optional(),
    words: z.array(z.string().min(1).max(120)).max(20).optional(),
    lemma: z.string().max(120).optional(),
    type: z.enum(WORD_TYPES).optional(),
    hint: z.string().max(600).optional(),
    selection: z.string().max(600).optional(),
    context: z.string().max(600).optional(),
    persian: z.string().max(120).optional(),
    entries: z.unknown().optional(),
  })
  .superRefine((value, ctx) => {
    const needs = (ok: boolean, message: string, path: string) => {
      if (!ok) ctx.addIssue({ code: 'custom', path: [path], message })
    }
    if (value.task === 'generate') {
      needs((value.words ?? []).length > 0, 'At least one word is required.', 'words')
    }
    if (
      value.task === 'regenerate' ||
      value.task === 'derive_noun_from_verb' ||
      value.task === 'derive_verb_from_noun'
    ) {
      needs(Boolean(value.lemma?.trim()), 'A lemma is required.', 'lemma')
    }
    if (value.task === 'meaning_for_selection') {
      needs(Boolean(value.selection?.trim()), 'A selection is required.', 'selection')
    }
    if (value.task === 'translate_from_persian') {
      needs(Boolean(value.persian?.trim()), 'A Persian word is required.', 'persian')
    }
    if (value.task === 'verify') {
      needs(value.entries !== undefined, 'Entries are required.', 'entries')
    }
  })
export type AiRequest = z.infer<typeof aiRequestSchema>
