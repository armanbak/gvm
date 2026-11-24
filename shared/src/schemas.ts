/**
 * Single source of truth for every data shape in Wortschatz. The web app and the
 * worker both import these schemas, so client-side validation errors and
 * server-side validation errors are literally the same code path.
 */
import { z } from 'zod'
import {
  ARTICLES,
  AUXILIARIES,
  CATEGORY_COLOR_KEYS,
  CEFR_LEVELS,
  KNOWN_STATUSES,
  PREPOSITION_CASES,
  REGISTERS,
  type WordType,
} from './constants'
import {
  ACCENT_COLORS,
  BACKGROUND_STYLES,
  CARD_STYLES,
  CORNER_STYLES,
  FONT_SCALES,
  FONT_WEIGHTS,
  HIGHLIGHT_COLORS,
  MOTION_CHOICES,
  NAV_ITEM_IDS,
  PLAYER_SEEK_OPTIONS,
  PLAYER_SPEEDS,
  PLAYER_SUBTITLE_FONT_MAX,
  PLAYER_THEMES,
  PLAYER_SUBTITLE_FONT_MIN,
  TEXT_SIZES,
  THEME_PACKS,
  UI_DENSITIES,
  UI_FONTS,
} from './settings'
import { DEFAULT_MODEL_ID } from './models'

/** Short opaque ids (ULIDs are 26 chars; we allow any stable string id). */
export const idSchema = z.string().min(1).max(64)

export const text = (max: number, min = 1) => z.string().trim().min(min).max(max)

export const nullableText = (max: number) => z.string().trim().max(max).nullable()

export const exampleSchema = z.object({
  german: text(300),
})
export type Example = z.infer<typeof exampleSchema>

/** A confusable close word shown under a meaning as "don't confuse with". */
export const similarWordSchema = z.object({
  word: text(60),
  differenceFa: text(600),
})
export type SimilarWord = z.infer<typeof similarWordSchema>

export const meaningSchema = z
  .object({
    persian: text(300),
    germanExplanation: text(600),
    persianNote: nullableText(600),
    preposition: text(30).nullable(),
    prepositionCase: z.enum(PREPOSITION_CASES).nullable(),
    isMain: z.boolean(),
    similarWords: z.array(similarWordSchema).max(3).default([]),
    examples: z.array(exampleSchema).min(2).max(8),
  })
  .superRefine((m, ctx) => {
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
export type Meaning = z.infer<typeof meaningSchema>

/* ---------- type specific details (stored in `details_json`) ---------- */

export const nounDetailsSchema = z.object({
  article: z.enum(ARTICLES),
  plural: text(80),
})
export type NounDetails = z.infer<typeof nounDetailsSchema>

export const verbDetailsSchema = z.object({
  mainVerb: text(80),
  praeteritum: text(80),
  partizipPerfekt: text(80),
  auxiliary: z.enum(AUXILIARIES),
  isReflexive: z.boolean(),
  reflexiveCase: z.enum(PREPOSITION_CASES).nullable(),
  isSeparable: z.boolean(),
})
export type VerbDetails = z.infer<typeof verbDetailsSchema>

export const adjectiveDetailsSchema = z.object({
  comparative: nullableText(80),
  superlative: nullableText(80),
  opposite: nullableText(80),
})
export type AdjectiveDetails = z.infer<typeof adjectiveDetailsSchema>

export const registerDetailsSchema = z.object({
  register: z.enum(REGISTERS),
  usageNote: nullableText(300),
})
export type RegisterDetails = z.infer<typeof registerDetailsSchema>

/* ---------- word (discriminated on `type` so bad details are rejected) ---------- */

/**
 * A noun's article has its own badge, so "der Tisch" typed in a hurry saves as
 * "Tisch". Only a leading article followed by a space is dropped: a verb called
 * "das" is left alone.
 */
const nounLemma = text(120).transform((lemma) => lemma.replace(/^(der|die|das)\s+/i, ''))

const wordShape = {
  lemma: text(120),
  cefrLevel: z.enum(CEFR_LEVELS).nullable(),
  isImportant: z.boolean(),
  knownStatus: z.enum(KNOWN_STATUSES),
  notes: nullableText(2000),
  meanings: z.array(meaningSchema).min(1).max(6),
}

const wordVariants = z.discriminatedUnion('type', [
  z.object({ ...wordShape, lemma: nounLemma, type: z.literal('noun'), details: nounDetailsSchema }),
  z.object({ ...wordShape, type: z.literal('verb'), details: verbDetailsSchema }),
  z.object({ ...wordShape, type: z.literal('adjective'), details: adjectiveDetailsSchema }),
  z.object({ ...wordShape, type: z.literal('phrase'), details: registerDetailsSchema }),
  z.object({ ...wordShape, type: z.literal('adverb'), details: registerDetailsSchema }),
  z.object({ ...wordShape, type: z.literal('other'), details: registerDetailsSchema }),
])

/** Enforces the "exactly one main meaning" rule on top of the per-meaning rules. */
export const wordSchema = wordVariants.superRefine((w, ctx) => {
  const mainCount = w.meanings.filter((m) => m.isMain).length
  if (mainCount !== 1) {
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
})
export type Word = z.infer<typeof wordSchema>
export type WordTypeVariant = Word['type']

/** A persisted word as returned by the API: identity, timestamps and folder links. */
export type StoredWord = Word & {
  id: string
  createdAt: string
  updatedAt: string
  sectionIds: string[]
  /** Categories the word was filed into directly, not through a section. */
  categoryIds?: string[]
}

export function detailsSchemaFor(type: WordType) {
  switch (type) {
    case 'noun':
      return nounDetailsSchema
    case 'verb':
      return verbDetailsSchema
    case 'adjective':
      return adjectiveDetailsSchema
    default:
      return registerDetailsSchema
  }
}

/* ---------- taxonomy ---------- */

export const categorySchema = z.object({
  id: idSchema,
  name: text(60),
  color: z.enum(CATEGORY_COLOR_KEYS),
  sortOrder: z.number().int(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
})
export type Category = z.infer<typeof categorySchema>

/** What the create form sends; the worker assigns id, sortOrder and timestamps. */
export const categoryInputSchema = z.object({
  name: text(60),
  color: z.enum(CATEGORY_COLOR_KEYS),
})
export const categoryPatchSchema = categoryInputSchema.partial().extend({
  sortOrder: z.number().int().min(0).max(9999).optional(),
})

export const sectionSchema = z.object({
  id: idSchema,
  categoryId: idSchema,
  name: text(60),
  sortOrder: z.number().int(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
})
export type Section = z.infer<typeof sectionSchema>

export const sectionInputSchema = z.object({
  categoryId: idSchema,
  name: text(60),
})
export const sectionPatchSchema = z.object({
  categoryId: idSchema.optional(),
  name: text(60).optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
})

/** New front-to-back order of every section in one category. */
export const sectionReorderSchema = z.object({
  categoryId: idSchema,
  sectionIds: z.array(idSchema).min(1).max(100),
})
export type SectionReorder = z.infer<typeof sectionReorderSchema>

/* ---------- users and settings ---------- */

export const userNameSchema = text(30, 2)

export const themeSchema = z.enum(['light', 'dark', 'system'])

export const settingsSchema = z.object({
  theme: themeSchema,
  // Every appearance key is defaulted so old clients, DB rows and backups
  // that only know the original theme keep validating.
  classicDesign: z.boolean().default(false),
  themePack: z.enum(THEME_PACKS).default('warm'),
  accent: z.enum(ACCENT_COLORS).default('indigo'),
  customAccent: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .default('#5563c1'),
  density: z.enum(UI_DENSITIES).default('cozy'),
  corners: z.enum(CORNER_STYLES).default('soft'),
  fontScale: z.enum(FONT_SCALES).default('default'),
  fontFamily: z.enum(UI_FONTS).default('inter'),
  contentFontFamily: z.enum(UI_FONTS).default('manrope'),
  fontWeight: z.enum(FONT_WEIGHTS).default('regular'),
  contentFontWeight: z.enum(FONT_WEIGHTS).default('medium'),
  textSize: z.enum(TEXT_SIZES).default('default'),
  background: z.enum(BACKGROUND_STYLES).default('aura'),
  backgroundIntensity: z.number().min(0.2).max(1.5).default(1),
  backgroundAnimated: z.boolean().default(true),
  customBackground: z.union([z.literal(''), z.string().regex(/^#[0-9a-f]{6}$/i)]).default(''),
  customSurface: z.union([z.literal(''), z.string().regex(/^#[0-9a-f]{6}$/i)]).default(''),
  customText: z.union([z.literal(''), z.string().regex(/^#[0-9a-f]{6}$/i)]).default(''),
  customBorder: z.union([z.literal(''), z.string().regex(/^#[0-9a-f]{6}$/i)]).default(''),
  cardStyle: z.enum(CARD_STYLES).default('elevated'),
  motion: z.enum(MOTION_CHOICES).default('full'),
  showPersian: z.boolean(),
  highlightColor: z.enum(HIGHLIGHT_COLORS).default('yellow'),
  defaultModel: z.string().max(80),
  bubbleModel: z.string().max(80).default(DEFAULT_MODEL_ID),
  askForProofread: z.boolean(),
  // Defaulted, not required: older apps and backups send only the first four keys.
  verbsToInfinitive: z.boolean().optional(),
  lemmaForm: z.enum(['input', 'infinitive', 'base']).default('input'),
  formHints: z.boolean().default(false),
  flexibleFields: z.boolean().default(true),
  fabLocked: z.boolean().default(true),
  showDuplicates: z.boolean().default(true),
  showQuickTheme: z.boolean().default(true),
  showQuickPersian: z.boolean().default(true),
  showQuickSignOut: z.boolean().default(true),
  showQuickAccounts: z.boolean().default(true),
  navOrder: z
    .array(z.enum(NAV_ITEM_IDS))
    .max(NAV_ITEM_IDS.length)
    .default([...NAV_ITEM_IDS]),
  hiddenNavItems: z.array(z.enum(NAV_ITEM_IDS)).max(NAV_ITEM_IDS.length).default([]),
  aiBatchSize: z.number().int().min(1).max(5).default(5),
  temperature: z.number().min(0).max(1).default(0.2),
  thinkingLevel: z.enum(['low', 'medium', 'high']).default('medium'),
  promptVersion: z.enum(['classic', 'detailed']).default('detailed'),
  examplesPerMeaning: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3),
  exampleLength: z.enum(['short', 'medium', 'long']).default('medium'),
  explanationSentences: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
  subtitleMode: z.enum(['overlay', 'lines']).default('overlay'),
  subtitleLines: z
    .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)])
    .default(3),
  subtitleOverlayLines: z
    .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)])
    .default(1),
  subtitleFollow: z.boolean().default(true),
  subtitleBlur: z.boolean().default(true),
  // Removed 'ask' and 'library_first' taps migrate to 'queue' so old DB rows
  // and clients keep validating.
  subtitleTap: z
    .preprocess(
      (v) => (v === 'ask' || v === 'library_first' ? 'queue' : v),
      z.enum(['persian', 'persian_only', 'queue']),
    )
    .default('queue'),
  playerSpeed: z.union(PLAYER_SPEEDS.map((speed) => z.literal(speed))).default(1),
  playerSeekSeconds: z.union(PLAYER_SEEK_OPTIONS.map((seconds) => z.literal(seconds))).default(10),
  playerQuality: z.string().trim().min(1).max(24).default('auto'),
  playerTheme: z.enum(PLAYER_THEMES).default('app'),
  playerUseGlobalLayout: z.boolean().default(true),
  playerSubtitleLayout: z
    .object({
      x: z.number().min(4).max(96),
      y: z.number().min(4).max(96),
      fontSize: z.number().min(PLAYER_SUBTITLE_FONT_MIN).max(PLAYER_SUBTITLE_FONT_MAX),
    })
    .default({ x: 50, y: 84, fontSize: 18 }),
  playerAutoplayNext: z.boolean().default(false),
  showRelatedVideos: z.boolean().default(true),
  showStarterSuggestions: z.boolean().default(true),
  watchFeedChannelIds: z.array(z.string().trim().min(1).max(64)).max(200).default([]),
  ignoredChannelIds: z.array(z.string().trim().min(1).max(64)).max(500).default([]),
  prefetchPersian: z.boolean().default(true),
  prefetchMinLevel: z.enum(CEFR_LEVELS).default('B1'),
  prefetchLookaheadMinutes: z
    .union([z.literal(1), z.literal(2), z.literal(5), z.literal(10)])
    .default(2),
  readingPrefetch: z.boolean().default(true),
  readingPrefetchMinLevel: z.enum(CEFR_LEVELS).default('B1'),
  readingPrefetchAheadWords: z
    .union([z.literal(20), z.literal(40), z.literal(60), z.literal(100)])
    .default(40),
  wordsPerPage: z
    .union([z.literal(10), z.literal(25), z.literal(50), z.literal(100), z.literal(-1)])
    .default(10),
  queueLimit: z.union([z.literal(20), z.literal(50), z.literal(100), z.literal(200)]).default(20),
  autoFetchMeanings: z.boolean().default(true),
  autoFetchBatchSize: z.union([z.literal(3), z.literal(5), z.literal(10)]).default(5),
})

export const createUserSchema = z.object({ name: userNameSchema })

export const userSchema = z.object({
  id: idSchema,
  name: userNameSchema,
  settings: settingsSchema,
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
})

export type User = z.infer<typeof userSchema>
