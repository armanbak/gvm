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
import { aiImageSchema, MAX_REVIEW_TEXT_CHARS } from './aiReview'
import { aiAudioSchema, MAX_SPEECH_TARGET_CHARS, SPEECH_MODES } from './aiSpeech'
import { MAX_GRAMMAR_TOPIC_CHARS } from './aiGrammar'
import { EXTRACT_COLORS, EXTRACT_MARKINGS } from './aiExtract'
import { EXAM_LEVELS, EXAM_MODULES, EXAM_PROVIDERS } from './aiExam'
import { MAX_TRANSLATION_TEXT_CHARS } from './books'

export const aiExampleSchema = z.object({
  de: z.string().min(1).max(300),
})

export const aiSimilarWordSchema = z.object({
  word: z.string().trim().min(1).max(60),
  differenceFa: z.string().trim().min(1).max(600),
})

export const aiMeaningSchema = z
  .object({
    isMain: z.boolean(),
    persian: z.string().min(1).max(300),
    persianNote: z.string().max(600).nullable().default(null),
    germanExplanation: z.string().min(1).max(600),
    preposition: z.string().max(30).nullable().default(null),
    prepositionCase: z.enum(PREPOSITION_CASES).nullable().default(null),
    similarWords: z.array(aiSimilarWordSchema).max(3).default([]),
    examples: z.array(aiExampleSchema).min(2).max(8),
  })
  .superRefine((m, ctx) => {
    // Mirrors `meaningSchema`: an accepted answer must never carry a
    // preposition without its case, or saving it throws at `aiWordToWord`.
    if (m.preposition === null && m.prepositionCase !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['prepositionCase'],
        message: 'A case can only be set together with a preposition.',
      })
    }
    if (m.preposition !== null && m.prepositionCase === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['prepositionCase'],
        message: 'Choose accusative or dative for this preposition.',
      })
    }
  })

/** Every type-specific field in one flat object; refinements decide what a type must supply. */
export const aiDetailsSchema = z.object({
  article: z.enum(ARTICLES).nullable().default(null),
  plural: z.string().max(80).nullable().default(null),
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

/**
 * Trims a detail string and maps blank ones to the visible '-' placeholder
 * the word card already shows for a missing plural. The stored schema
 * requires these fields non-empty (`text(80)`), while the worker only
 * rejects null/'' — so without this, an accepted entry with a
 * whitespace-only form would throw later at save time.
 */
function orDash(v: unknown): string {
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : '-'
}

const aiWordBase = z.object({
  lemma: z.string().min(1).max(120),
  type: z.enum(WORD_TYPES),
  cefrLevel: z.string().max(8).nullable().default(null),
  details: aiDetailsSchema.prefault({}),
  meanings: z.array(aiMeaningSchema).min(1).max(6),
  /**
   * The meaning this word has in the sentence it was tapped in. Only context
   * tasks fill this; null means "same as the general/main meaning".
   */
  contextMeaning: z.string().trim().max(300).nullable().default(null),
  /** Nuance for that sentence-specific meaning, written in Persian. */
  contextNote: z.string().trim().max(600).nullable().default(null),
  needsReview: z.boolean().default(false),
  reviewNote: z.string().max(600).nullable().default(null),
})

/** Per-type field rules + the "exactly one main meaning" rule. */
function refineAiWord(flexible: boolean) {
  return (w: z.infer<typeof aiWordBase>, ctx: z.RefinementCtx): void => {
    const d = w.details
    const issue = (key: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: ['details', key], message })
    if (w.type === 'noun') {
      if (missing(d.article)) issue('article', 'A noun needs an article (der/die/das).')
      // The plural may genuinely not exist (mass nouns); accepting it empty
      // stores '-', which is exactly what the word card shows.
      if (missing(d.plural) && !flexible) issue('plural', 'A noun needs a plural form.')
    }
    if (w.type === 'verb') {
      if (missing(d.mainVerb)) issue('mainVerb', 'A verb needs its main verb.')
      if (missing(d.praeteritum)) issue('praeteritum', 'A verb needs its Präteritum.')
      if (missing(d.partizipPerfekt)) issue('partizipPerfekt', 'A verb needs its Partizip II.')
      if (missing(d.auxiliary)) issue('auxiliary', 'A verb needs an auxiliary (haben/sein).')
    }
    if (w.type === 'adjective') {
      // Grades may not exist at all (relational adjectives such as
      // "betrieblich"). In flexible mode they can simply be left empty;
      // otherwise the model must flag the entry for review with an
      // explanation — otherwise a missing grade is still a model omission.
      const excused = flexible || (w.needsReview && !missing(w.reviewNote?.trim()))
      if (missing(d.comparative) && !excused)
        issue('comparative', 'An adjective needs a comparative form.')
      if (missing(d.superlative) && !excused)
        issue('superlative', 'An adjective needs a superlative form.')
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
}

export const aiWordSchema = aiWordBase.superRefine(refineAiWord(false))
/**
 * The same contract with empty optional fields accepted: adjective
 * grades/opposite and the noun plural may be null. Everything the stored
 * word needs (article, verb forms, register, meanings) is still required.
 */
export const aiWordSchemaFlexible = aiWordBase.superRefine(refineAiWord(true))
export const aiResponseSchema = z.object({ words: z.array(aiWordSchema).max(20) })
export const aiResponseSchemaFlexible = z.object({ words: z.array(aiWordSchemaFlexible).max(20) })

/** Picks the strict or the flexible answer schema for one validation run. */
export function aiWordSchemaFor(flexible: boolean) {
  return flexible ? aiWordSchemaFlexible : aiWordSchema
}

/** Picks the strict or the flexible response schema for one validation run. */
export function aiResponseSchemaFor(flexible: boolean) {
  return flexible ? aiResponseSchemaFlexible : aiResponseSchema
}
export type AiResponse = z.infer<typeof aiResponseSchema>
export type AiWord = z.infer<typeof aiWordSchema>

/**
 * Tiny answer for the instant Persian bubble in Watch: the contextual Persian
 * meaning plus a short explanation of what it means in that sentence. No
 * examples or full-entry fields. Both fields stay small so a tap stays fast;
 * `persianNote` is optional for old cached answers and older workers.
 */
export const persianOnlyResponseSchema = z.object({
  persian: z.string().trim().min(1).max(300).nullable(),
  persianNote: z.string().trim().max(600).nullable().default(null),
  /** Optional base form/lemma when the form-hints setting is on. */
  lemma: z.string().trim().max(120).nullable().default(null),
  /** Optional short Persian note about a split verb or fixed preposition. */
  formNote: z.string().trim().max(300).nullable().default(null),
})
export type PersianOnlyResponse = z.infer<typeof persianOnlyResponseSchema>

/**
 * Form-hint variant for the Gemini response schema. The fields are already
 * nullable, but Gemini only forces the ones listed in `required`; optional
 * keys can be omitted entirely, which made the model drop `lemma`/`formNote`
 * and left the bubble looking as if separable verbs were not recognised.
 * Required + nullable keeps the keys present and still allows null.
 */
export const persianOnlyFormHintsResponseSchema = persianOnlyResponseSchema.required({
  lemma: true,
  formNote: true,
})

/**
 * One paragraph of the instant prefetch answer: the selection as sent, the
 * model's CEFR estimate for the German word as used in that sentence, the
 * Persian meaning, and a short explanation of that meaning in the sentence.
 * The client filters by level and writes only the accepted answers into its
 * sentence-keyed Persian cache.
 */
export const persianBatchItemSchema = z.object({
  selection: z.string().trim().min(1).max(120),
  level: z.enum(CEFR_LEVELS).nullable().default(null),
  persian: z.string().trim().min(1).max(300).nullable(),
  persianNote: z.string().trim().max(600).nullable().default(null),
  /** Optional base form/lemma when the form-hints setting is on. */
  lemma: z.string().trim().max(120).nullable().default(null),
  /** Optional short Persian note about a split verb or fixed preposition. */
  formNote: z.string().trim().max(300).nullable().default(null),
})
export type PersianBatchItem = z.infer<typeof persianBatchItemSchema>

/**
 * Batch answer for background prefetch. One item per requested selection, in
 * the same order, so the client can pair answers back without a second lookup.
 */
export const persianBatchResponseSchema = z.object({
  items: z.array(persianBatchItemSchema).max(20),
})
export type PersianBatchResponse = z.infer<typeof persianBatchResponseSchema>

/** Form-hint batch variant; see `persianOnlyFormHintsResponseSchema`. */
export const persianBatchItemFormHintsSchema = persianBatchItemSchema.required({
  lemma: true,
  formNote: true,
})
export const persianBatchFormHintsResponseSchema = z.object({
  items: z.array(persianBatchItemFormHintsSchema).max(20),
})

/**
 * One model entry that failed validation while its batch siblings passed.
 * The worker salvages valid words instead of discarding the whole batch, and
 * reports exactly which positions were unusable and why — so the UI can offer
 * an informed retry instead of a mystery "did not come back".
 */
export const aiInvalidWordSchema = z.object({
  index: z.number().int().min(0).max(200),
  lemma: z.string().max(120).nullable(),
  message: z.string().min(1).max(300),
})
export type AiInvalidWord = z.infer<typeof aiInvalidWordSchema>

/**
 * Which key slot answered a batch. Slot numbers only — never key material.
 * `tried` lists every slot attempted in order, so a disclosed multi-key
 * failover is visible instead of silent.
 */
export const aiSlotSchema = z.object({
  index: z.number().int().min(0),
  count: z.number().int().min(1),
  tried: z.array(z.number().int().min(0)).max(50),
})
export type AiSlot = z.infer<typeof aiSlotSchema>

/**
 * Normalizes a German lemma for batch reconciliation: casefolded, collapsed
 * whitespace, surrounding quotes/punctuation and a leading definite article
 * stripped, plus a leading `sich ` tolerated both ways. The model is allowed
 * to correct spelling and (with lemmaForm set) return a base form, so
 * an exact string match cries wolf almost every time.
 */
export function normalizeGermanLemma(value: string): string {
  // Full casefold: "STRASSE" must reconcile with "Straße", which plain
  // lowercasing keeps apart.
  let out = value.toLocaleLowerCase('de').replace(/ß/g, 'ss').trim().replace(/\s+/g, ' ')
  out = out.replace(/^["'„“”'«»([]+/, '').replace(/["'„“”'«»()\].,;:!?]+$/, '')
  out = out.replace(/^(der|die|das|den|dem|des)\s+/u, '')
  return out.trim()
}

/**
 * Which requested words genuinely did not come back. Count-aware (duplicate
 * requests need duplicate answers) and rename-tolerant: when the model
 * returned at least as many entries as requested, unmatched names are treated
 * as corrections/infinitive conversions rather than misses, so a batch of 10
 * that came back as 10 is never flagged. Only a true shortfall — or an
 * unmatched name within a short batch — is reported, explicitly, for the user
 * to retry by hand. No silent refetch happens here.
 */
export function findMissingWords(requested: string[], returnedLemmas: string[]): string[] {
  if (requested.length === 0) return []
  const available = new Map<string, number>()
  for (const lemma of returnedLemmas) {
    const key = normalizeGermanLemma(lemma)
    available.set(key, (available.get(key) ?? 0) + 1)
  }
  const missing: string[] = []
  for (const word of requested) {
    const key = normalizeGermanLemma(word)
    const left = available.get(key) ?? 0
    if (left > 0) {
      available.set(key, left - 1)
      continue
    }
    // Tolerate a leading `sich ` either way (`sich beeilen` vs `beeilen`).
    const alt = key.startsWith('sich ') ? key.slice(5) : `sich ${key}`
    const altLeft = available.get(alt) ?? 0
    if (altLeft > 0) {
      available.set(alt, altLeft - 1)
      continue
    }
    missing.push(word)
  }
  // Full-size answer with renamed lemmas (spelling fix, infinitive) counts as
  // delivered: flagging it missed would loop forever on retry. Only report
  // misses up to the actual shortfall so the message stays truthful.
  if (returnedLemmas.length >= requested.length) return []
  return missing.slice(0, Math.max(0, requested.length - returnedLemmas.length))
}

function normalizeCefr(value: string | null): CefrLevel | null {
  if (!value) return null
  const up = value.trim().toUpperCase()
  return (CEFR_LEVELS as readonly string[]).includes(up) ? (up as CefrLevel) : null
}

/** Turns one validated AI word into the app's own word representation. */
export function aiWordToWord(ai: AiWord, notes: string | null = null): Word {
  return wordSchema.parse({
    lemma: ai.lemma,
    type: ai.type,
    cefrLevel: normalizeCefr(ai.cefrLevel),
    isImportant: false,
    knownStatus: 'unknown',
    notes,
    details: pickDetails(ai),
    meanings: ai.meanings.map((m) => ({
      persian: m.persian,
      persianNote: m.persianNote || null,
      germanExplanation: m.germanExplanation,
      preposition: m.preposition || null,
      prepositionCase: m.prepositionCase || null,
      isMain: m.isMain,
      similarWords: (m.similarWords ?? []).map((s) => ({
        word: s.word.trim(),
        differenceFa: s.differenceFa.trim(),
      })),
      examples: m.examples.map((e) => ({ german: e.de })),
    })),
  })
}

/** Narrows the flat AI details object down to the fields the word type owns. */
function pickDetails(ai: AiWord): Word['details'] {
  const d = ai.details
  if (ai.type === 'noun') {
    return {
      article: d.article ?? 'das',
      plural: orDash(d.plural),
    }
  }
  if (ai.type === 'verb') {
    return {
      mainVerb: orDash(d.mainVerb ?? ai.lemma),
      praeteritum: orDash(d.praeteritum),
      partizipPerfekt: orDash(d.partizipPerfekt),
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
  return geminiSchemaFrom(aiResponseSchema)
}

/**
 * Any Zod schema converted the Gemini-safe way (same normalizer as the word
 * answers: no `anyOf` unions, no `minItems`, `nullable: true` instead of
 * null-type arrays). Review answers reuse this instead of duplicating it.
 */
export function geminiSchemaFrom(schema: z.ZodType): Record<string, unknown> {
  const raw = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' })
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
  'persian_only',
  'persian_batch',
  'derive_noun_from_verb',
  'derive_verb_from_noun',
  'derive_adjective',
  'derive_from_adjective',
  'translate_from_persian',
  'verify',
  'review_text',
  'explain_grammar',
  'translate_text',
  'exam_guide',
  'exam_questions',
  'compare_words',
  'extract_words',
  'reading_text',
  'writing_prompt',
  'speaking_prompt',
  'speak_review',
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
    /**
     * Bulk `generate` coordination: which word batch this request carries.
     * The worker maps it onto a Gemini key slot
     * (`(batchIndex + keyOffset) % keyCount`) so every batch in one import run
     * uses a separate key (fixed round-robin, cycling when batches outnumber
     * keys). Absent = legacy random pick, used by all single-word tasks and
     * old clients.
     */
    batchIndex: z.number().int().min(0).max(1000).optional(),
    batchCount: z.number().int().min(1).max(200).optional(),
    /**
     * Random per-run start offset picked by the browser. Without it every run
     * would start at slot 0 and small imports would only ever use the first
     * key; with it the load spreads across all keys over time while batches
     * within one run still get consecutive (separate) slots. Explicit per
     * click — never a silent retry.
     */
    keyOffset: z.number().int().min(0).max(1000000).optional(),
    /**
     * Optional word-form hints for instant Persian and queue lookups: return
     * the base form/lemma and recognise separable verbs and fixed prepositions.
     * Off by default so existing requests keep the plain contextual meaning.
     */
    formHints: z.boolean().optional(),
    words: z.array(z.string().min(1).max(120)).max(20).optional(),
    lemma: z.string().max(120).optional(),
    type: z.enum(WORD_TYPES).optional(),
    hint: z.string().max(600).optional(),
    selection: z.string().max(600).optional(),
    context: z.string().max(600).optional(),
    /**
     * The exact subtitle line the learner tapped. `context` may carry the
     * surrounding cue window; this field anchors the sense to the tapped line.
     */
    cue: z.string().max(600).optional(),
    /**
     * Per-word context sentences for bulk `generate` and `persian_batch`,
     * aligned by position with `words` (e.g. Watch queue items each carry the
     * cue window they were heard in). Lets one batched request keep every
     * word's sentence sense. Absent = legacy context-free batch.
     */
    contexts: z.array(z.string().max(600)).max(20).optional(),
    /** Per-word tapped lines, aligned with `words` and `contexts`. */
    cues: z.array(z.string().max(600)).max(20).optional(),
    persian: z.string().max(120).optional(),
    entries: z.unknown().optional(),
    /**
     * Text/presentation review: the German text to correct (typed by the
     * user). At least one of `text` / `image` is required for `review_text`.
     * Reading translation reuses the field for the selected passage.
     */
    text: z.string().max(Math.max(MAX_REVIEW_TEXT_CHARS, MAX_TRANSLATION_TEXT_CHARS)).optional(),
    /** A browser-downscaled photo of the text, sent inline to Gemini. */
    image: aiImageSchema.optional(),
    /** The level the review grade is calibrated to (chosen on the page). */
    targetLevel: z.enum(CEFR_LEVELS).optional(),
    /**
     * Grammar explanation: the German grammar topic to explain (typed by the
     * user, for example "Passiv im Präsens").
     */
    grammar: z.string().max(MAX_GRAMMAR_TOPIC_CHARS).optional(),
    /** Exam preparation: which exam provider the guide questions belong to. */
    examProvider: z.enum(EXAM_PROVIDERS).optional(),
    /** Exam preparation: CEFR level of the exam. */
    examLevel: z.enum(EXAM_LEVELS).optional(),
    /**
     * Reading practice accepts every CEFR level, including A1 and C2, which no
     * exam level covers. Kept apart from `examLevel` so exam requests stay
     * constrained to the levels an exam actually offers.
     */
    readingLevel: z.enum(CEFR_LEVELS).optional(),
    /** Exam preparation: the theme a question set is generated for. */
    examTheme: z.string().trim().max(120).optional(),
    /** Exam preparation: optional focus module (Lesen, Hören, ...). */
    examModule: z.enum(EXAM_MODULES).optional(),
    /** How many practice questions the model should write (1-12). */
    questionCount: z.number().int().min(1).max(12).optional(),
    /** Photo extraction: which kind of mark to read. */
    marking: z.enum(EXTRACT_MARKINGS).optional(),
    /** Photo extraction: highlighter colour when `marking` is `highlight`. */
    markingColor: z.enum(EXTRACT_COLORS).optional(),
    /** Reading practice: optional theme for the generated text. */
    readingTopic: z.string().trim().max(120).optional(),
    /** Writing practice: optional theme for the generated exam prompt. */
    writingTopic: z.string().trim().max(120).optional(),
    /** Speaking practice: optional theme for the generated presentation prompt. */
    speakingTopic: z.string().trim().max(120).optional(),
    /** Speaking practice: presentation or read-aloud pronunciation check. */
    speechMode: z.enum(SPEECH_MODES).optional(),
    /** Pronunciation practice: the sentence the learner was asked to read. */
    speechTarget: z.string().trim().max(MAX_SPEECH_TARGET_CHARS).optional(),
    /** A browser recording, sent inline to Gemini for spoken practice. */
    audio: aiAudioSchema.optional(),
  })
  .superRefine((value, ctx) => {
    const needs = (ok: boolean, message: string, path: string) => {
      if (!ok) ctx.addIssue({ code: 'custom', path: [path], message })
    }
    if (value.task === 'generate') {
      needs((value.words ?? []).length > 0, 'At least one word is required.', 'words')
      needs(
        value.contexts === undefined || value.contexts.length === (value.words ?? []).length,
        'Contexts must align one-to-one with words.',
        'contexts',
      )
      needs(
        value.cues === undefined || value.cues.length === (value.words ?? []).length,
        'Cues must align one-to-one with words.',
        'cues',
      )
    }
    if (value.task === 'persian_batch') {
      needs((value.words ?? []).length > 0, 'At least one word is required.', 'words')
      needs(
        value.contexts === undefined || value.contexts.length === (value.words ?? []).length,
        'Contexts must align one-to-one with words.',
        'contexts',
      )
      needs(
        value.cues === undefined || value.cues.length === (value.words ?? []).length,
        'Cues must align one-to-one with words.',
        'cues',
      )
    }
    if (value.task === 'compare_words') {
      const count = (value.words ?? []).length
      needs(count >= 2, 'Compare at least two words.', 'words')
      needs(count <= 8, 'Compare at most eight words at a time.', 'words')
    }
    if (
      value.task === 'regenerate' ||
      value.task === 'derive_noun_from_verb' ||
      value.task === 'derive_verb_from_noun' ||
      value.task === 'derive_adjective' ||
      value.task === 'derive_from_adjective'
    ) {
      needs(Boolean(value.lemma?.trim()), 'A lemma is required.', 'lemma')
    }
    if (value.task === 'meaning_for_selection' || value.task === 'persian_only') {
      needs(Boolean(value.selection?.trim()), 'A selection is required.', 'selection')
    }
    if (value.task === 'translate_from_persian') {
      needs(Boolean(value.persian?.trim()), 'A Persian word is required.', 'persian')
    }
    if (value.task === 'verify') {
      needs(value.entries !== undefined, 'Entries are required.', 'entries')
    }
    if (value.task === 'review_text') {
      needs(
        Boolean(value.text?.trim()) || value.image !== undefined,
        'A text or a photo is required.',
        'text',
      )
    }
    if (value.task === 'explain_grammar') {
      needs(Boolean(value.grammar?.trim()), 'A grammar topic is required.', 'grammar')
    }
    if (value.task === 'translate_text') {
      needs(Boolean(value.text?.trim()), 'A text to translate is required.', 'text')
    }
    if (value.task === 'exam_guide') {
      needs(Boolean(value.examProvider), 'Choose an exam provider.', 'examProvider')
      needs(Boolean(value.examLevel), 'Choose an exam level.', 'examLevel')
    }
    if (value.task === 'exam_questions') {
      needs(Boolean(value.examProvider), 'Choose an exam provider.', 'examProvider')
      needs(Boolean(value.examLevel), 'Choose an exam level.', 'examLevel')
      needs(Boolean(value.examTheme?.trim()), 'Choose a theme.', 'examTheme')
    }
    if (value.task === 'extract_words') {
      needs(value.image !== undefined, 'A photo is required.', 'image')
    }
    if (value.task === 'reading_text') {
      needs(Boolean(value.readingLevel ?? value.examLevel), 'Choose a level.', 'readingLevel')
    }
    if (value.task === 'writing_prompt') {
      needs(Boolean(value.examLevel), 'Choose a level.', 'examLevel')
    }
    if (value.task === 'speaking_prompt') {
      needs(Boolean(value.examLevel), 'Choose a level.', 'examLevel')
    }
    if (value.task === 'speak_review') {
      needs(value.audio !== undefined, 'A recording is required.', 'audio')
      needs(
        value.speechMode !== 'pronunciation' || Boolean(value.speechTarget?.trim()),
        'The sentence to read is required.',
        'speechTarget',
      )
    }
  })
export type AiRequest = z.infer<typeof aiRequestSchema>
