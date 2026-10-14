/**
 * Video subtitle learning: caption cues, YouTube sources and the separable
 * verb particles the lookup uses to recombine split verbs ("fange … an" →
 * "anfangen"). Transport only — fetching lives in the worker, rendering in
 * the web app.
 */
import { z } from 'zod'

/** One subtitle cue: seconds since the video start plus its plain text. */
export const captionCueSchema = z.object({
  start: z.number().min(0),
  end: z.number().min(0),
  text: z.string().min(1).max(600),
})
export type CaptionCue = z.infer<typeof captionCueSchema>

/** A single subtitle track: manual captions or auto-generated (ASR). */
export const captionTrackSchema = z.object({
  lang: z.string().min(2).max(12),
  kind: z.enum(['manual', 'asr']),
  cues: z.array(captionCueSchema).max(5000),
})
export type CaptionTrack = z.infer<typeof captionTrackSchema>

/** Everything the player needs for one video. */
export const videoCaptionsSchema = z.object({
  videoId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{11}$/, 'Not a YouTube video id.'),
  title: z.string().max(300),
  tracks: z.array(captionTrackSchema).max(10),
})
export type VideoCaptions = z.infer<typeof videoCaptionsSchema>

/** One playlist entry: enough to list it and fetch its captions on tap. */
export const playlistVideoSchema = z.object({
  videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  title: z.string().max(300),
})
export type PlaylistVideo = z.infer<typeof playlistVideoSchema>

export const playlistSchema = z.object({
  playlistId: z.string().min(10).max(64),
  title: z.string().max(300),
  videos: z.array(playlistVideoSchema).max(500),
})
export type VideoPlaylist = z.infer<typeof playlistSchema>

/** A named video group, backed by a real library category. */
export const videoGroupSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(60),
  categoryId: z.string().min(1).max(64),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type VideoGroup = z.infer<typeof videoGroupSchema>

export const createVideoGroupSchema = z.object({
  name: z.string().trim().min(1).max(60),
})
export type CreateVideoGroup = z.infer<typeof createVideoGroupSchema>

/** One saved video: a YouTube link with a user-chosen name. */
export const libraryVideoSchema = z.object({
  id: z.string().min(1).max(64),
  groupId: z.string().min(1).max(64),
  kind: z.literal('youtube'),
  videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  title: z.string().min(1).max(120),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type LibraryVideo = z.infer<typeof libraryVideoSchema>

export const createLibraryVideoSchema = z.object({
  groupId: z.string().min(1).max(64),
  videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  title: z.string().trim().min(1).max(120),
})
export type CreateLibraryVideo = z.infer<typeof createLibraryVideoSchema>

export const updateLibraryVideoSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  groupId: z.string().min(1).max(64).optional(),
})
export type UpdateLibraryVideo = z.infer<typeof updateLibraryVideoSchema>

/** One saved YouTube playlist, optionally linked to a library group. */
export const savedPlaylistSchema = z.object({
  id: z.string().min(1).max(64),
  playlistId: z.string().min(10).max(64),
  title: z.string().min(1).max(300),
  groupId: z.string().min(1).max(64).nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type SavedPlaylist = z.infer<typeof savedPlaylistSchema>

export const createSavedPlaylistSchema = z.object({
  playlistId: z.string().regex(/^[A-Za-z0-9_-]{10,64}$/),
  title: z.string().trim().min(1).max(300).optional(),
  groupId: z.string().min(1).max(64).optional(),
  groupName: z.string().trim().min(1).max(60).optional(),
})
export type CreateSavedPlaylist = z.infer<typeof createSavedPlaylistSchema>

export const importPlaylistVideosSchema = z.object({
  groupId: z.string().min(1).max(64),
  videos: z
    .array(
      z.object({
        videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
        title: z.string().trim().min(1).max(300),
      }),
    )
    .min(1)
    .max(50),
})
export type ImportPlaylistVideos = z.infer<typeof importPlaylistVideosSchema>

/**
 * German separable verb particles that are (almost) never anything else. When
 * one of these ends the clause after a verb stem ("fange … an"), the lookup
 * recombines them ("anfangen") before asking the AI.
 */
export const SEPARABLE_PREFIXES = [
  'ab',
  'an',
  'auf',
  'aus',
  'ein',
  'zu',
  'zurück',
  'zusammen',
  'auseinander',
  'weg',
  'weiter',
  'fest',
  'frei',
  'los',
  'fort',
  'heim',
  'heraus',
  'herein',
  'herauf',
  'herunter',
  'hinauf',
  'hinunter',
  'nieder',
  'vorbei',
  'voran',
  'entgegen',
  'hinterher',
  'dazu',
] as const

/**
 * Particles that double as prepositions or adverbs ("nach", "vor", "um",
 * "über", …). Only treated as separable when they stand clause-finally
 * (last word token of the sentence) after a verb-like stem — "Kommst du
 * mit?" is a split verb, "Ich gehe nach Hause" is not. The AI still sees
 * the full sentence and overrules a bad guess.
 */
export const AMBIGUOUS_PARTICLES = [
  'bei',
  'mit',
  'nach',
  'vor',
  'um',
  'über',
  'unter',
  'durch',
  'wider',
  'her',
  'hin',
] as const

/** Auxiliary/copula forms that are never a separable-verb stem. */
const NON_VERB_STEMS = new Set([
  'ist',
  'sind',
  'war',
  'waren',
  'hat',
  'haben',
  'habe',
  'hast',
  'wird',
  'werden',
  'werde',
  'wirst',
  'bin',
  'bist',
])

/** One automatic separable-verb guess: the split seen plus its infinitive. */
export interface SeparableDetection {
  /** The tapped surface form, as typed. */
  surface: string
  /** The clause-final particle found (lowercased). */
  particle: string
  /** Best-effort infinitive guess (lowercased); may equal surface on failure. */
  infinitive: string
  /** True whenever a particle was found (even if the infinitive is a guess). */
  split: boolean
}

/** Lowercase words for comparison; keeps ß and umlauts intact. */
export function lowerWord(word: string): string {
  return word.toLowerCase()
}

/** Splits a sentence into lowercase word tokens, dropping punctuation. */
function sentenceTokens(sentence: string): string[] {
  return sentence
    .split(/[^\p{L}\p{N}äöüÄÖÜß]+/gu)
    .filter(Boolean)
    .map(lowerWord)
}

/** Looks verb-like (conjugated present or infinitive), not a noun/article. */
function looksLikeVerbForm(surface: string, stemIndex: number): boolean {
  const s = lowerWord(surface.trim())
  if (s.length < 3 || NON_VERB_STEMS.has(s)) return false
  // Mid-sentence capitalised words are almost always nouns, not verbs.
  if (stemIndex > 0 && /^[A-ZÄÖÜ]/.test(surface.trim())) return false
  return (
    s.endsWith('en') ||
    s.endsWith('ern') ||
    s.endsWith('eln') ||
    s.endsWith('e') ||
    s.endsWith('st') ||
    s.endsWith('t') ||
    s.endsWith('n')
  )
}

/** Reverses the i→ie / a→ä / o→ö / u→ü umlaut of du/er forms. */
function deUmlaut(stem: string): string {
  return stem.replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u')
}

/**
 * Best-effort stem → base infinitive stem ("fäng" → "fang", "mach" → "mach",
 * "arbeitest" → "arbeit"). Returns null when no verb ending is recognised
 * (Präteritum/irregulars such as "fing" stay unresolved for the AI).
 */
function toBaseStem(surfaceLower: string): string | null {
  const s = surfaceLower
  if (s.endsWith('en') && s.length > 3) return deUmlaut(s.slice(0, -2))
  if (s.endsWith('ern') || s.endsWith('eln')) return null
  if (s.endsWith('est') && s.length > 4) return deUmlaut(s.slice(0, -3))
  if (s.endsWith('st') && s.length > 3 && !s.endsWith('ist')) return deUmlaut(s.slice(0, -2))
  if (s.endsWith('et') && s.length > 3) return deUmlaut(s.slice(0, -2))
  if (s.endsWith('t') && s.length > 3) return deUmlaut(s.slice(0, -1))
  if (s.endsWith('e') && s.length > 2) return deUmlaut(s.slice(0, -1))
  return null
}

/** Base stem + particle → infinitive guess ("fang" + "an" → "anfangen"). */
function toSeparableInfinitive(surface: string, particle: string): string {
  const s = lowerWord(surface.trim())
  const base = toBaseStem(s)
  if (!base) return surface
  return `${particle}${base}en`
}

/**
 * Finds a separable particle for a verb stem inside one sentence: the last
 * standalone prefix after the stem wins ("Ich fange morgen an" → "an").
 * Safe prefixes match anywhere after the stem; ambiguous prepositions only
 * when clause-final ("Kommst du mit?" → "mit", but "Ich gehe nach Hause"
 * stays null). Returns null when the sentence carries no particle or the
 * tapped word does not look like a verb.
 */
export function findSeparableParticle(stem: string, sentence: string): string | null {
  return detectSeparableVerb(stem, sentence)?.particle ?? null
}

/**
 * Detects a split separable verb automatically. Returns the particle plus a
 * best-effort infinitive guess, or null when there is no particle (or the
 * tapped word is not verb-like). The AI prompt always carries the full
 * sentence and overrules a bad guess — irregular Präteritum stems such as
 * "fing … an" keep the particle but leave the infinitive to the model.
 */
export function detectSeparableVerb(surface: string, sentence: string): SeparableDetection | null {
  const tokens = sentenceTokens(sentence)
  const stemLower = lowerWord(surface.trim())
  if (!stemLower) return null
  const stemIndex = tokens.indexOf(stemLower)
  if (stemIndex === -1) return null
  if (!looksLikeVerbForm(surface, stemIndex)) return null
  const safe = new Set<string>(SEPARABLE_PREFIXES)
  const ambiguous = new Set<string>(AMBIGUOUS_PARTICLES)
  const lastIndex = tokens.length - 1
  for (let i = lastIndex; i > stemIndex; i -= 1) {
    const token = tokens[i]
    if (!token) continue
    if (safe.has(token)) {
      return { surface, particle: token, infinitive: toSeparableInfinitive(surface, token), split: true }
    }
    // Ambiguous prepositions only count clause-finally.
    if (ambiguous.has(token) && i === lastIndex) {
      return { surface, particle: token, infinitive: toSeparableInfinitive(surface, token), split: true }
    }
  }
  return null
}

/**
 * Recombines a split verb ("fange" + "an" → "anfangen", "fängt" + "an" →
 * "anfangen"). Falls back to the stem unchanged when no particle is found
 * or no verb ending is recognised, letting the AI resolve it from context.
 */
export function recombineSeparableVerb(stem: string, sentence: string): string {
  const detected = detectSeparableVerb(stem, sentence)
  if (!detected) return stem
  return detected.infinitive
}
