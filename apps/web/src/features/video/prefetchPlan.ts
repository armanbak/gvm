import { detectSeparableVerb, type CaptionCue, type CefrLevel } from '@wortschatz/shared'
import { cueContext } from '../../lib/captions'
import { cefrAtLeast, readPersianLevel } from './persianLevels'
import { persianCacheKey } from './persianCache'
import { tokenize } from './subtitleTokens'

export interface PrefetchCandidate {
  /** Recombined form used for the lookup and the cache key. */
  selection: string
  /** Word as it appears in the cue, kept for diagnostics and queue rows. */
  surface: string
  /** Full neighbour context, exactly what a tap sends. */
  sentence: string
  /** The exact cue line the word appears in; anchors the AI to its sense. */
  cue: string
  /** Sentence-keyed Persian cache key; also dedupes the plan. */
  key: string
}

export interface PrefetchPlanInput {
  cues: CaptionCue[]
  /** Current playback position in seconds. */
  time: number
  /** How many minutes of upcoming video to cover. */
  lookaheadMinutes: number
  /** Only selections at or above this CEFR level are planned. */
  minLevel: CefrLevel
  /** Hard cap for one planner run. */
  maxWords?: number
  /** Cached AI level: undefined = never seen, null = unknown. */
  levelOf?: (selection: string) => CefrLevel | null | undefined
  /** Extra filter for words already cached, queued or in flight. */
  include?: (candidate: PrefetchCandidate) => boolean
}

const DEFAULT_MAX_WORDS = 24

/**
 * Pure lookahead planner: walks the cues inside the configured video-time
 * window and returns unique sentence-specific selections that are not known
 * to be below the reader's level. The hook adds cache/queue/in-flight filters
 * and turns the result into batch requests.
 */
export function planPrefetchWords(input: PrefetchPlanInput): PrefetchCandidate[] {
  const { cues, time, lookaheadMinutes } = input
  return planWindow(input, cues, firstCueIndex(cues, time), time + lookaheadMinutes * 60, time)
}

function planWindow(
  input: Omit<PrefetchPlanInput, 'time' | 'lookaheadMinutes'>,
  cues: CaptionCue[],
  firstIndex: number,
  windowEnd: number,
  skipBefore: number,
): PrefetchCandidate[] {
  const { minLevel, maxWords = DEFAULT_MAX_WORDS, levelOf = readPersianLevel, include } = input
  if (cues.length === 0 || maxWords <= 0) return []
  const seen = new Set<string>()
  const planned: PrefetchCandidate[] = []
  let index = firstIndex

  for (; index < cues.length; index += 1) {
    const cue = cues[index]
    if (!cue) continue
    if (cue.start > windowEnd) break
    if (cue.end <= skipBefore) continue

    const sentence = cueContext(cues, index)
    const nextCue = cues[index + 1]?.text
    for (const token of tokenize(cue.text)) {
      // The batch request caps each selection at 120 chars; a giant compound
      // or a malformed cue line would otherwise fail the whole request.
      if (token.word.length < 2 || token.word.length > 120 || !/\p{L}/u.test(token.word)) continue
      const detected = detectSeparableVerb(token.word, sentence, cue.text, nextCue)
      const selection = detected?.infinitive ?? token.word
      if (selection.length > 120) continue
      const key = persianCacheKey(selection, sentence)
      if (seen.has(key)) continue
      seen.add(key)

      const level = levelOf(selection)
      // undefined means we have no estimate yet: ask once and cache it.
      // null means the model could not judge; never keep retrying it.
      if (level === null) continue
      if (level !== undefined && !cefrAtLeast(level, minLevel)) continue

      const candidate: PrefetchCandidate = {
        selection,
        surface: token.word,
        sentence,
        cue: cue.text,
        key,
      }
      if (include && !include(candidate)) continue
      planned.push(candidate)
      if (planned.length >= maxWords) return planned
    }
  }
  return planned
}

/**
 * First cue that can still be heard at `time`. Overlaps are rare, but walking
 * back a couple of cues makes the planner safe for them without a full scan.
 */
function firstCueIndex(cues: CaptionCue[], time: number): number {
  let low = 0
  let high = cues.length
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if ((cues[mid]?.start ?? 0) <= time) low = mid + 1
    else high = mid
  }
  return Math.max(0, low - 3)
}
