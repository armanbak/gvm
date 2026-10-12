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
] as const

/**
 * Particles that double as prepositions or adverbs ("nach", "vor", "um",
 * "über", …). Never recombined automatically — "Ich gehe nach Hause" is not
 * a split verb. The AI still sees the full sentence and decides.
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

/** Lowercase words for comparison; keeps ß and umlauts intact. */
export function lowerWord(word: string): string {
  return word.toLowerCase()
}

/**
 * Finds a separable particle for a verb stem inside one sentence: the last
 * standalone prefix from the list wins ("Ich fange morgen an" → "an").
 * Returns null when the sentence carries no particle.
 */
export function findSeparableParticle(stem: string, sentence: string): string | null {
  const tokens = sentence
    .split(/[^\p{L}\p{N}äöüÄÖÜß]+/gu)
    .filter(Boolean)
    .map(lowerWord)
  const stemLower = lowerWord(stem)
  const stemIndex = tokens.indexOf(stemLower)
  if (stemIndex === -1) return null
  const prefixes = new Set<string>(SEPARABLE_PREFIXES)
  for (let i = tokens.length - 1; i > stemIndex; i -= 1) {
    const token = tokens[i]
    if (token && prefixes.has(token)) return token
  }
  return null
}

/**
 * Recombines a split verb ("fange" + "an" → "anfangen"). Only the ich-form
 * (stem ending in "e") recombines cleanly; anything else returns the stem
 * unchanged and lets the AI resolve it from the sentence context.
 */
export function recombineSeparableVerb(stem: string, sentence: string): string {
  const particle = findSeparableParticle(stem, sentence)
  if (!particle) return stem
  if (stem.length > 2 && stem.endsWith('e')) return `${particle}${stem.slice(0, -1)}en`
  return stem
}
