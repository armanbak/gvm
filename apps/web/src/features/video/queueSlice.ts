import { createSlice, type PayloadAction } from '@reduxjs/toolkit'

/** Background Persian fetch state for one queued word. */
export type PersianStatus = 'idle' | 'loading' | 'ready' | 'failed'

/** One word waiting for a lookup: surface form plus where it was heard. */
export interface QueueItem {
  id: string
  surface: string
  sentence: string
  /** Exact subtitle line the word was tapped in; notes should quote this. */
  cue?: string | null
  videoId: string | null
  videoTitle: string | null
  time: number | null
  /** Library shelf; nulls resolve through My Videos at save time. */
  groupId: string | null
  categoryId: string | null
  /**
   * Stable per-video bucket (`yt:<id>` or `local:<name>:<size>:<modified>`).
   * Optional only so old tests and old persisted rows keep validating; the
   * reducer fills it on enqueue.
   */
  videoKey?: string
  /**
   * Legacy tap-time trennbar infinitive (e.g. "anfangen" for "fange … an").
   * New rows leave it null: the model resolves the form from the sentence.
   */
  infinitive?: string | null
  /** Legacy split particle that came with `infinitive` (e.g. "an"). */
  particle?: string | null
  /** Persian meaning from an instant lookup; absent until looked up. */
  persian?: string | null
  persianNote?: string | null
  /**
   * Recognised full form from the instant answer: separable infinitive,
   * fixed-preposition unit or phrase. Queue lookups use it instead of the
   * clicked surface; null falls back to the surface.
   */
  persianLemma?: string | null
  /** Short Persian note about the split verb, fixed preposition or phrase. */
  persianFormNote?: string | null
  persianStatus?: PersianStatus
  /** Sentence the cached Persian was translated for; guards polysemy reuse. */
  persianSentence?: string | null
  /** Bubble model that produced the cached Persian; guards model switches. */
  persianModel?: string | null
}

const QUEUE_PREFIX = 'wortschatz.videoQueue.v2:'
const QUEUE_INDEX_KEY = 'wortschatz.videoQueue.v2.index'
const LEGACY_STORAGE_KEY = 'wortschatz.videoQueue.v1'

/** Exported for tests: one localStorage key per video bucket. */
export function queueStorageKey(videoKey: string): string {
  return `${QUEUE_PREFIX}${encodeURIComponent(videoKey)}`
}
/** Exported for tests: the index ordering the per-video keys. */
export const QUEUE_INDEX_STORAGE_KEY = QUEUE_INDEX_KEY
/** Legacy flat key, kept only for migrating old queues. */
export const QUEUE_STORAGE_KEY = LEGACY_STORAGE_KEY
/**
 * Absolute safety cap (largest queueLimit option). The user-facing limit lives
 * in settings and is enforced at queue time; the reducer never drops below it.
 */
export const MAX_QUEUE_ITEMS = 200
/** Previous hardcoded cap, kept for tests migrating old expectations. */
export const DEFAULT_QUEUE_LIMIT = 20

/** Stable bucket for a YouTube video. Uploads get their own local key. */
export function videoKeyFor(videoId: string | null | undefined): string | null {
  return videoId ? `yt:${videoId}` : null
}

/** The bucket an item belongs to, deriving it for old rows without `videoKey`. */
export function queueItemVideoKey(item: Pick<QueueItem, 'videoKey' | 'videoId'>): string {
  return item.videoKey ?? videoKeyFor(item.videoId) ?? 'legacy'
}

/** Current video's queue, without leaking other videos' words into the panel. */
export function queueForVideo(
  queue: QueueItem[],
  videoKey: string | null | undefined,
): QueueItem[] {
  if (!videoKey) return []
  return queue.filter((item) => queueItemVideoKey(item) === videoKey)
}

/**
 * The unit a queue row stands for: the phrase, infinitive or other recognised
 * form from the instant answer, falling back to the tapped word when the tap
 * did not resolve one (queue-only mode or a failed lookup).
 */
export function queueUnit(
  item: Pick<QueueItem, 'surface' | 'persianLemma' | 'infinitive'>,
): string {
  return item.persianLemma?.trim() || item.infinitive?.trim() || item.surface.trim()
}

/** Lowercased words inside a queued unit, for phrase-wide highlights and taps. */
export function queueUnitWords(unit: string): string[] {
  return unit
    .toLocaleLowerCase('de')
    .split(/[^\p{L}\p{N}'’-]+/u)
    .filter(Boolean)
}

/**
 * True when this row is the entry for exactly this surface in this sentence.
 * Word and phrase rows are separate entries, so this is the dedupe/toggle
 * identity; `queueItemMatchesWord` additionally sees phrase membership.
 */
export function queueItemMatchesSurface(
  item: Pick<QueueItem, 'surface' | 'sentence'>,
  surface: string,
  sentence: string,
): boolean {
  return (
    item.sentence === sentence &&
    item.surface.trim().toLocaleLowerCase('de') === surface.trim().toLocaleLowerCase('de')
  )
}

/**
 * True when `surface` belongs to this row's recognised unit. A phrase row
 * matches every word of "Angst vor"; the word row for "Angst" only matches
 * itself.
 */
export function queueItemMatchesWord(
  item: Pick<QueueItem, 'surface' | 'sentence' | 'persianLemma' | 'infinitive'>,
  surface: string,
  sentence: string,
): boolean {
  if (item.sentence !== sentence) return false
  const word = surface.trim().toLocaleLowerCase('de')
  if (!word) return false
  if (item.surface.trim().toLocaleLowerCase('de') === word) return true
  return queueUnitWords(queueUnit(item)).includes(word)
}

function normalizeItem(item: QueueItem, fallbackKey: string): QueueItem {
  return {
    ...item,
    videoId: item.videoId ?? null,
    videoTitle: item.videoTitle ?? null,
    time: item.time ?? null,
    groupId: item.groupId ?? null,
    categoryId: item.categoryId ?? null,
    videoKey: item.videoKey ?? videoKeyFor(item.videoId) ?? fallbackKey,
    cue: typeof item.cue === 'string' ? item.cue : null,
    infinitive: typeof item.infinitive === 'string' ? item.infinitive : null,
    particle: typeof item.particle === 'string' ? item.particle : null,
    persian: typeof item.persian === 'string' ? item.persian : null,
    persianNote: typeof item.persianNote === 'string' ? item.persianNote : null,
    persianLemma: typeof item.persianLemma === 'string' ? item.persianLemma : null,
    persianFormNote: typeof item.persianFormNote === 'string' ? item.persianFormNote : null,
    persianSentence: typeof item.persianSentence === 'string' ? item.persianSentence : null,
    persianModel: typeof item.persianModel === 'string' ? item.persianModel : null,
    persianStatus: item.persianStatus ?? 'idle',
  }
}

function parseItems(raw: string | null, fallbackKey: string): QueueItem[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is QueueItem => {
        if (
          typeof item !== 'object' ||
          item === null ||
          typeof (item as QueueItem).surface !== 'string' ||
          typeof (item as QueueItem).sentence !== 'string'
        ) {
          return false
        }
        // An earlier transcript study wrote words into the queue with this
        // marker. That flow is cache-only now, so drop those auto-added rows
        // instead of leaving them behind to trigger full-entry lookups.
        return (item as QueueItem & { prefetched?: unknown }).prefetched !== true
      })
      .map((item) => normalizeItem(item, fallbackKey))
      .slice(0, MAX_QUEUE_ITEMS)
  } catch {
    return []
  }
}

function readIndex(): string[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(QUEUE_INDEX_KEY)
    if (raw === null) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((key): key is string => typeof key === 'string')
  } catch {
    return []
  }
}

function groupByVideo(queue: QueueItem[]): Map<string, QueueItem[]> {
  const groups = new Map<string, QueueItem[]>()
  for (const item of queue) {
    const key = queueItemVideoKey(item)
    const bucket = groups.get(key) ?? []
    bucket.push(item)
    groups.set(key, bucket)
  }
  return groups
}

function writeGroups(groups: Map<string, QueueItem[]>): void {
  const keys = [...groups.keys()]
  let previous: string[] = []
  try {
    previous = readIndex()
    for (const [key, items] of groups) {
      localStorage.setItem(queueStorageKey(key), JSON.stringify(items.slice(0, MAX_QUEUE_ITEMS)))
    }
    localStorage.setItem(QUEUE_INDEX_KEY, JSON.stringify(keys))
  } catch {
    /* private mode: the queue simply does not survive a refresh */
    return
  }
  // Drop per-video keys that no longer have a queue (cleared/removed).
  try {
    for (const key of previous) {
      if (!groups.has(key)) localStorage.removeItem(queueStorageKey(key))
    }
  } catch {
    /* storage unavailable */
  }
}

function load(): QueueItem[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const indexed = readIndex()
    const keys = indexed.length > 0 ? indexed : []
    const out: QueueItem[] = []
    const seen = new Set<string>()
    if (keys.length > 0) {
      for (const key of keys) {
        for (const item of parseItems(localStorage.getItem(queueStorageKey(key)), key)) {
          if (seen.has(item.id)) continue
          seen.add(item.id)
          out.push(item)
        }
      }
      return out
    }

    // No v2 index yet: migrate the old flat queue once, grouping each row by
    // its video id. The legacy key is removed so an empty v2 queue stays empty.
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY)
    if (legacyRaw === null) return []
    const legacy = parseItems(legacyRaw, 'legacy')
    if (legacy.length === 0) return []
    for (const item of legacy) {
      if (seen.has(item.id)) continue
      seen.add(item.id)
      out.push(item)
    }
    writeGroups(groupByVideo(out))
    localStorage.removeItem(LEGACY_STORAGE_KEY)
    return out
  } catch {
    return []
  }
}

const initialState: QueueItem[] = load()

const queueSlice = createSlice({
  name: 'videoQueue',
  initialState,
  reducers: {
    enqueue(state, action: PayloadAction<Omit<QueueItem, 'id'>>) {
      const videoKey = action.payload.videoKey ?? videoKeyFor(action.payload.videoId) ?? 'legacy'
      const inVideo = state.filter((item) => queueItemVideoKey(item) === videoKey)
      if (inVideo.length >= MAX_QUEUE_ITEMS) return
      const { surface, sentence } = action.payload
      // Word and phrase rows are separate entries: dedupe only the exact
      // surface. The caller enqueues the tapped word and, when the instant
      // answer recognised one, the phrase next to it.
      if (inVideo.some((item) => queueItemMatchesSurface(item, surface, sentence))) return
      state.push({
        persian: null,
        persianStatus: 'idle',
        ...action.payload,
        videoKey,
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      })
    },
    dequeue(state, action: PayloadAction<string>) {
      return state.filter((item) => item.id !== action.payload)
    },
    /** Clears every video's queue. */
    clearQueue() {
      return []
    },
    /** Clears only one video's queue; other videos keep theirs. */
    clearVideoQueue(state, action: PayloadAction<string>) {
      return state.filter((item) => queueItemVideoKey(item) !== action.payload)
    },
    persianLoading(
      state,
      action: PayloadAction<
        | string
        | {
            surface: string
            sentence?: string | null
            videoKey?: string | null
            model?: string | null
          }
      >,
    ) {
      const surface = typeof action.payload === 'string' ? action.payload : action.payload.surface
      const sentence = typeof action.payload === 'string' ? undefined : action.payload.sentence
      const videoKey = typeof action.payload === 'string' ? undefined : action.payload.videoKey
      const model = typeof action.payload === 'string' ? undefined : action.payload.model
      const matches = (entry: QueueItem): boolean =>
        entry.surface.toLowerCase() === surface.toLowerCase() &&
        (videoKey === undefined || queueItemVideoKey(entry) === videoKey)
      const exact =
        sentence === undefined
          ? undefined
          : state.find((entry) => matches(entry) && entry.sentence === sentence)
      // Sentence-bound when one is given: a miss must never poke another
      // sentence's row (only the legacy string payload keeps surface-only).
      const item = sentence === undefined ? state.find(matches) : exact
      if (item) {
        const modelChanged = model !== undefined && item.persianModel !== model
        if (model !== undefined) item.persianModel = model
        if (item.persianStatus !== 'ready' || modelChanged) {
          item.persianStatus = 'loading'
        }
      }
    },
    persianReady(
      state,
      action: PayloadAction<{
        surface: string
        persian: string
        persianNote?: string | null
        lemma?: string | null
        formNote?: string | null
        sentence?: string | null
        videoKey?: string | null
        model?: string | null
        /** User-facing cap, so a late phrase row does not overfill the queue. */
        queueLimit?: number
      }>,
    ) {
      const matches = (entry: QueueItem): boolean =>
        entry.surface.toLowerCase() === action.payload.surface.toLowerCase() &&
        (action.payload.videoKey === undefined ||
          queueItemVideoKey(entry) === action.payload.videoKey)
      const exact =
        action.payload.sentence === undefined || action.payload.sentence === null
          ? undefined
          : state.find((entry) => matches(entry) && entry.sentence === action.payload.sentence)
      // Sentence-bound when one is given; only the legacy no-sentence payload
      // falls back to the first row with that surface.
      const item =
        action.payload.sentence === undefined || action.payload.sentence === null
          ? state.find(matches)
          : exact
      if (item) {
        const lemma = action.payload.lemma?.trim() ?? ''
        const surface = item.surface.trim()
        if (lemma && lemma.toLocaleLowerCase('de') !== surface.toLocaleLowerCase('de')) {
          // The instant answer explains the larger unit, not the tapped word.
          // Keep the word row for its own meaning and give the recognised unit
          // a separate row carrying this answer.
          item.persianStatus = item.persian ? 'ready' : 'idle'
          const videoKey = queueItemVideoKey(item)
          const sentence = action.payload.sentence ?? item.sentence
          const existing = state.find(
            (entry) =>
              queueItemVideoKey(entry) === videoKey &&
              queueItemMatchesSurface(entry, lemma, sentence),
          )
          if (existing) {
            existing.persian = action.payload.persian
            existing.persianNote = action.payload.persianNote ?? null
            existing.persianLemma = lemma
            existing.persianFormNote = action.payload.formNote ?? null
            existing.persianStatus = 'ready'
            if (action.payload.sentence !== undefined)
              existing.persianSentence = action.payload.sentence
            if (action.payload.model !== undefined) existing.persianModel = action.payload.model
            return
          }
          const limit = Math.min(action.payload.queueLimit ?? MAX_QUEUE_ITEMS, MAX_QUEUE_ITEMS)
          const inVideo = state.filter((entry) => queueItemVideoKey(entry) === videoKey)
          if (inVideo.length >= limit) return
          state.push({
            ...item,
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
            surface: lemma,
            infinitive: null,
            particle: null,
            persian: action.payload.persian,
            persianNote: action.payload.persianNote ?? null,
            persianLemma: lemma,
            persianFormNote: action.payload.formNote ?? null,
            persianStatus: 'ready',
            persianSentence: action.payload.sentence ?? item.sentence,
            persianModel: action.payload.model ?? null,
          })
          return
        }
        item.persian = action.payload.persian
        item.persianNote = action.payload.persianNote ?? null
        item.persianLemma = action.payload.lemma ?? null
        item.persianFormNote = action.payload.formNote ?? null
        if (action.payload.sentence !== undefined) item.persianSentence = action.payload.sentence
        if (action.payload.model !== undefined) item.persianModel = action.payload.model
        item.persianStatus = 'ready'
      }
    },
    persianFailed(
      state,
      action: PayloadAction<
        string | { surface: string; sentence?: string | null; videoKey?: string | null }
      >,
    ) {
      const surface = typeof action.payload === 'string' ? action.payload : action.payload.surface
      const sentence = typeof action.payload === 'string' ? undefined : action.payload.sentence
      const videoKey = typeof action.payload === 'string' ? undefined : action.payload.videoKey
      const matches = (entry: QueueItem): boolean =>
        entry.surface.toLowerCase() === surface.toLowerCase() &&
        (videoKey === undefined || queueItemVideoKey(entry) === videoKey)
      const exact =
        sentence === undefined
          ? undefined
          : state.find((entry) => matches(entry) && entry.sentence === sentence)
      const item = sentence === undefined ? state.find(matches) : exact
      if (item && item.persianStatus !== 'ready') item.persianStatus = 'failed'
    },
  },
})

export const {
  enqueue,
  dequeue,
  clearQueue,
  clearVideoQueue,
  persianLoading,
  persianReady,
  persianFailed,
} = queueSlice.actions
export const queueReducer = queueSlice.reducer

/** Local mirror so each video's queue survives a reload in its own bucket. */
export function persistQueue(queue: QueueItem[]): void {
  if (typeof localStorage === 'undefined') return
  writeGroups(groupByVideo(queue))
}
