/**
 * Video subtitle learning: caption cues, YouTube sources and the German
 * separable-verb helpers used by photo extraction and legacy queue hints
 * ("fange … an" → "anfangen"). Transport only — fetching lives in the worker,
 * rendering in the web app.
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
  videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/, 'Not a YouTube video id.'),
  title: z.string().max(300),
  tracks: z.array(captionTrackSchema).max(10),
})
export type VideoCaptions = z.infer<typeof videoCaptionsSchema>

/** One playlist entry: enough to list it and fetch its captions on tap. */
export const playlistVideoSchema = z.object({
  videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  title: z.string().max(300),
  thumbnailUrl: z.string().max(2000).optional(),
  channelId: z.string().max(64).nullable().optional(),
  channelTitle: z.string().max(300).optional(),
  durationText: z.string().max(40).nullable().optional(),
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
  thumbnailUrl: z.string().max(2000).nullable().optional(),
  channelId: z.string().max(64).nullable().optional(),
  channelTitle: z.string().max(300).nullable().optional(),
  durationText: z.string().max(40).nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type LibraryVideo = z.infer<typeof libraryVideoSchema>

export const createLibraryVideoSchema = z.object({
  groupId: z.string().min(1).max(64),
  videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  title: z.string().trim().min(1).max(120),
  thumbnailUrl: z.string().max(2000).optional(),
  channelId: z.string().max(64).nullable().optional(),
  channelTitle: z.string().max(300).optional(),
  durationText: z.string().max(40).nullable().optional(),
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
  thumbnailUrl: z.string().max(2000).nullable().optional(),
  channelId: z.string().max(64).nullable().optional(),
  channelTitle: z.string().max(300).nullable().optional(),
  videoCountText: z.string().max(80).nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type SavedPlaylist = z.infer<typeof savedPlaylistSchema>

export const createSavedPlaylistSchema = z.object({
  playlistId: z.string().regex(/^[A-Za-z0-9_-]{10,64}$/),
  title: z.string().trim().min(1).max(300).optional(),
  groupId: z.string().min(1).max(64).optional(),
  groupName: z.string().trim().max(60).optional(),
  thumbnailUrl: z.string().max(2000).optional(),
  channelId: z.string().max(64).optional(),
  channelTitle: z.string().max(300).optional(),
  videoCountText: z.string().max(80).optional(),
})
export type CreateSavedPlaylist = z.infer<typeof createSavedPlaylistSchema>

export const importPlaylistVideosSchema = z.object({
  groupId: z.string().min(1).max(64),
  videos: z
    .array(
      z.object({
        videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
        title: z.string().trim().min(1).max(300),
        thumbnailUrl: z.string().max(2000).optional(),
        channelId: z.string().max(64).nullable().optional(),
        channelTitle: z.string().max(300).optional(),
        durationText: z.string().max(40).nullable().optional(),
      }),
    )
    .min(1)
    .max(50),
})
export type ImportPlaylistVideos = z.infer<typeof importPlaylistVideosSchema>

/**
 * German separable verb particles that are (almost) never anything else.
 * Photo extraction uses them to normalise a marked stem whose prefix is
 * stranded at the end of its clause ("fange … an" → "anfangen").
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
  // A word-initial umlaut is lexical ("ändern", "öffnen", "üben"): mutated
  // strong-verb stems always keep a consonant or prefix before the vowel, so
  // reversing the first letter would corrupt the infinitive ("abanderen").
  if (/^[äöü]/u.test(stem)) return stem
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

/**
 * Present-tense i-stems whose infinitive has e ("gib" → "geben",
 * "lies" → "lesen"). deUmlaut only reverses umlauts, so without this map
 * the guesser mangles the most common verbs ("aufgiben", "vorlien").
 * Keyed by the deUmlauted base stem from toBaseStem.
 */
const E_WECHSEL_FIX: Record<string, string> = {
  gib: 'geb',
  li: 'les',
  sieh: 'seh',
  nimm: 'nehm',
  trit: 'tret',
  tritt: 'tret',
  sprich: 'sprech',
  hilf: 'helf',
  triff: 'treff',
  wirf: 'werf',
  stirb: 'sterb',
  brich: 'brech',
  gil: 'gelt',
  stiehl: 'stehl',
  befiehl: 'befehl',
  empfiehl: 'empfehl',
  vergis: 'vergess',
  mis: 'mess',
  fris: 'fress',
  is: 'ess',
  geschieh: 'gescheh',
}

/** Base stem + particle → infinitive guess ("fang" + "an" → "anfangen"). */
function toSeparableInfinitive(surface: string, particle: string): string {
  const s = lowerWord(surface.trim())
  const raw = toBaseStem(s)
  if (!raw) return surface
  const base = E_WECHSEL_FIX[raw] ?? raw
  // Word-initial umlauts are the lexical stems of -ern/-eln verbs ("änder" →
  // "ändern", "ähnel" → "ähneln"): they take only "n". No umlaut-initial
  // -ieren verb exists, so this cannot bite the "verlier"/"frier" class.
  if (/^[äöü]/u.test(base) && (base.endsWith('er') || base.endsWith('el'))) {
    return `${particle}${base}n`
  }
  return `${particle}${base}en`
}

/**
 * Clause starts that captions often lack commas for: a subordinate clause
 * after the particle must not hide the stranded prefix ("… an weil ich muss"
 * is still "anfangen"). Coordinating "und/oder/aber/sondern" likewise ends
 * the verb bracket ("macht das Licht aus und geht").
 */
const SUBORDINATE_SPLIT =
  /\b(dass|weil|wenn|als|ob|obwohl|damit|sodass|so\s*dass|während|bevor|nachdem|bis|seitdem|sobald|falls)\b/iu

const COORD_SPLIT = /\b(und|oder|aber|sondern)\b/iu

/** Words a preposition governs: determiner/possessive before its noun. */
const DETERMINERS = new Set([
  'der',
  'die',
  'das',
  'den',
  'dem',
  'des',
  'ein',
  'eine',
  'einen',
  'einem',
  'einer',
  'eines',
  'mein',
  'meine',
  'meinen',
  'meinem',
  'meiner',
  'dein',
  'deine',
  'deinen',
  'deinem',
  'deiner',
  'sein',
  'seine',
  'seinen',
  'seinem',
  'seiner',
  'ihr',
  'ihre',
  'ihren',
  'ihrem',
  'ihrer',
  'unser',
  'unsere',
  'unseren',
  'unserem',
  'euer',
  'eure',
  'euren',
  'eurem',
  'kein',
  'keine',
  'keinen',
  'keinem',
  'keiner',
  'dieser',
  'diese',
  'diesen',
  'diesem',
  'dieses',
  'jeder',
  'jede',
  'jeden',
  'jedem',
  'alle',
  'allen',
  'allem',
  'beim',
  'vom',
  'zum',
  'zur',
  'im',
  'am',
  'ans',
  'aufs',
])

/** Pronouns a preposition governs ("mit dir", "auf dich"). */
const GOVERNED_PRONOUNS = new Set([
  'mir',
  'mich',
  'dir',
  'dich',
  'ihm',
  'ihn',
  'ihr',
  'sich',
  'uns',
  'euch',
  'ihnen',
  'sich',
])

/** Clause boundary words: the verb bracket ends before a new clause. */
const BOUNDARY_WORDS = new Set([
  'und',
  'oder',
  'aber',
  'sondern',
  'denn',
  'dass',
  'weil',
  'wenn',
  'als',
  'ob',
  'obwohl',
  'damit',
  'sodass',
  'während',
  'bevor',
  'nachdem',
  'bis',
  'seitdem',
  'sobald',
  'falls',
])

/** Clause containing the tapped stem: punctuation plus conjunction splits. */
function clauseContainingStem(sentence: string, stemLower: string): string | null {
  const chunks = sentence
    .split(/[,;:.!?]+/u)
    .flatMap((part) => part.split(SUBORDINATE_SPLIT))
    .flatMap((part) => part.split(COORD_SPLIT))
  // `\b` needs a `\w` transition, so it never matches before stems starting
  // with ä/ö/ü (non-word under JS). Unicode lookarounds work for every stem.
  const escaped = stemLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const wordPattern = new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'iu')
  for (const chunk of chunks) {
    if (wordPattern.test(chunk)) return chunk
  }
  return null
}

/** True when the token after a candidate still belongs to its complement. */
function hasNominalComplement(next: string | undefined): boolean {
  if (next === undefined) return false
  if (DETERMINERS.has(next) || GOVERNED_PRONOUNS.has(next)) return true
  return false
}

/**
 * Scans one clause chunk for a stranded particle after the stem. A
 * candidate counts only when nothing of its own clause follows it: end of
 * chunk, a clause boundary word, or the "zu" of a zu-infinitive ("fang an
 * zu arbeiten" keeps "an"). A candidate directly governing a determiner
 * or pronoun ("auf dem Berg", "mit dir") is a preposition, never a
 * particle. Returns the last valid candidate so an earlier preposition
 * ("fange mit dem Training an") never steals the true final particle.
 */
/** geben-forms of the existential "es gibt" ("there is"), never separable. */
const EXISTENTIAL_GEBEN = new Set([
  'gebe',
  'gibst',
  'gibt',
  'gebt',
  'geben',
  'gib',
  'gab',
  'gabst',
  'gaben',
  'gabt',
])

function particleInClause(surface: string, clause: string): SeparableDetection | null {
  const stemLower = lowerWord(surface.trim())
  const tokens = sentenceTokens(clause)
  const stemIndex = tokens.indexOf(stemLower)
  if (stemIndex === -1) return null
  if (!looksLikeVerbForm(surface, stemIndex)) return null
  // "Es gibt auf dieser Welt …" is existential ("there is"), not "aufgeben":
  // a geben-form directly governed by dummy "es" never splits. (True
  // "aufgeben" has a personal subject: "er gibt das Rauchen auf".)
  if (EXISTENTIAL_GEBEN.has(stemLower) && tokens[stemIndex - 1] === 'es') return null
  const safe = new Set<string>(SEPARABLE_PREFIXES)
  const ambiguous = new Set<string>(AMBIGUOUS_PARTICLES)
  let found: string | null = null
  for (let i = stemIndex + 1; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (!token || (!safe.has(token) && !ambiguous.has(token))) continue
    const next = tokens[i + 1]
    // "zu" before an infinitive verb is the infinitive marker, not a prefix.
    if (token === 'zu' && next !== undefined && /^(.*en|.*ern|.*eln)$/.test(next)) continue
    if (next === undefined || BOUNDARY_WORDS.has(next) || next === 'zu') {
      found = token
      continue
    }
    // Stranded means stranded: a governed noun/pronoun after it disqualifies.
    if (hasNominalComplement(next)) continue
    // Any other lowercase follower belongs to the same clause → preposition.
    continue
  }
  if (!found) return null
  return {
    surface,
    particle: found,
    infinitive: toSeparableInfinitive(surface, found),
    split: true,
  }
}

/**
 * Finds a separable particle for a verb stem: the stranded prefix of the
 * stem's own clause ("Ich fange morgen an" → "an").
 * Mid-clause prepositions never count — "Ich stehe auf dem Berg" stays null
 * even though "auf" is a separable prefix, and "Ich fange mit dem Training
 * an" still finds "an" despite the earlier "mit". Returns null when the
 * sentence carries no particle or the tapped word is not verb-like.
 */
export function findSeparableParticle(
  stem: string,
  sentence: string,
  cueText?: string,
  nextCueText?: string,
): string | null {
  return detectSeparableVerb(stem, sentence, cueText, nextCueText)?.particle ?? null
}

/**
 * Detects a split separable verb automatically. Only a stranded particle
 * counts for both safe prefixes and ambiguous prepositions ("Kommst du
 * mit?" → "mit", but "Ich gehe mit dir" and "Ich stehe auf dem Berg" stay
 * null). Subtitle sentences routinely span several cues, so scopes widen
 * until one hits: the tapped cue alone, then the tapped cue plus the next
 * cue (verb and particle split across the line break: "Ich fange morgen" /
 * "mit dem Training an"), then the full joined context. Narrow scopes win
 * so trailing neighbour cues ("… an" + "Gute Nacht") or a next sentence
 * never bury or steal the particle. Returns the particle plus a
 * best-effort infinitive guess, or null when there is no particle (or the
 * tapped word is not verb-like). The AI prompt always carries the full
 * sentence and overrules a bad guess — irregular Präteritum stems such as
 * "fing … an" keep the particle but leave the infinitive to the model.
 */
export function detectSeparableVerb(
  surface: string,
  sentence: string,
  cueText?: string,
  nextCueText?: string,
): SeparableDetection | null {
  const stemLower = lowerWord(surface.trim())
  if (!stemLower) return null
  // Narrowest scope first: the tapped cue alone.
  if (cueText && cueText.trim()) {
    const cueClause = clauseContainingStem(cueText, stemLower)
    if (cueClause) {
      const hit = particleInClause(surface, cueClause)
      if (hit) return hit
    }
    // Verb and particle split across the line break: the particle lives in
    // the next cue. Joined without the outer neighbours, so a following
    // cue ("Gute Nacht") cannot trail the particle here.
    if (nextCueText && nextCueText.trim()) {
      const joined = `${cueText} ${nextCueText}`
      const joinedClause = clauseContainingStem(joined, stemLower)
      if (joinedClause) {
        const hit = particleInClause(surface, joinedClause)
        if (hit) return hit
      }
    }
  }
  const clause = clauseContainingStem(sentence, stemLower)
  if (!clause) return null
  return particleInClause(surface, clause)
}

/** "fange … an → anfangen" when a split verb is detected, else null. */
export function separableSplitLabel(
  surface: string,
  sentence: string,
  cueText?: string,
  nextCueText?: string,
): string | null {
  const detected = detectSeparableVerb(surface, sentence, cueText, nextCueText)
  if (!detected || detected.infinitive.toLowerCase() === surface.toLowerCase()) return null
  return `${detected.surface} … ${detected.particle} → ${detected.infinitive}`
}

/**
 * Recombines a split verb ("fange" + "an" → "anfangen", "fängt" + "an" →
 * "anfangen"). Falls back to the stem unchanged when no particle is found
 * or no verb ending is recognised, letting the AI resolve it from context.
 */
export function recombineSeparableVerb(
  stem: string,
  sentence: string,
  cueText?: string,
  nextCueText?: string,
): string {
  const detected = detectSeparableVerb(stem, sentence, cueText, nextCueText)
  if (!detected) return stem
  return detected.infinitive
}
