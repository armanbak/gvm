import { createSlice, type PayloadAction } from '@reduxjs/toolkit'

/** Background Persian fetch state for one queued word. */
export type PersianStatus = 'idle' | 'loading' | 'ready' | 'failed'

/** One word waiting for a lookup: surface form plus where it was heard. */
export interface QueueItem {
  id: string
  surface: string
  sentence: string
  videoId: string | null
  videoTitle: string | null
  time: number | null
  /** Library shelf; nulls resolve through My Videos at save time. */
  groupId: string | null
  categoryId: string | null
  /** Recombined trennbar infinitive (e.g. "anfangen" for "fange … an"); null when none. */
  infinitive?: string | null
  /** Split particle found with the infinitive (e.g. "an"); null when none. */
  particle?: string | null
  /** Persian meaning from an instant lookup; absent until looked up. */
  persian?: string | null
  persianNote?: string | null
  persianStatus?: PersianStatus
  /** Sentence the cached Persian was translated for; guards polysemy reuse. */
  persianSentence?: string | null
}

const STORAGE_KEY = 'wortschatz.videoQueue.v1'
/** Exported for tests: the localStorage key mirroring the queue. */
export const QUEUE_STORAGE_KEY = STORAGE_KEY
/**
 * Absolute safety cap (largest queueLimit option). The user-facing limit lives
 * in settings and is enforced at queue time; the reducer never drops below it.
 */
export const MAX_QUEUE_ITEMS = 200
/** Previous hardcoded cap, kept for tests migrating old expectations. */
export const DEFAULT_QUEUE_LIMIT = 20

function load(): QueueItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (item): item is QueueItem =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as QueueItem).surface === 'string' &&
          typeof (item as QueueItem).sentence === 'string',
      )
      .map((item) => ({
        ...item,
        videoId: item.videoId ?? null,
        videoTitle: item.videoTitle ?? null,
        time: item.time ?? null,
        groupId: item.groupId ?? null,
        categoryId: item.categoryId ?? null,
        infinitive: typeof item.infinitive === 'string' ? item.infinitive : null,
        particle: typeof item.particle === 'string' ? item.particle : null,
        persian: typeof item.persian === 'string' ? item.persian : null,
        persianNote: typeof item.persianNote === 'string' ? item.persianNote : null,
        persianSentence: typeof item.persianSentence === 'string' ? item.persianSentence : null,
        persianStatus: item.persianStatus ?? 'idle',
      }))
      .slice(0, MAX_QUEUE_ITEMS)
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
      if (state.length >= MAX_QUEUE_ITEMS) return
      const { surface, sentence } = action.payload
      // Same surface in a different sentence is a different sense/particle.
      if (
        state.some(
          (item) =>
            item.surface.toLowerCase() === surface.toLowerCase() && item.sentence === sentence,
        )
      )
        return
      state.push({
        persian: null,
        persianStatus: 'idle',
        ...action.payload,
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      })
    },
    dequeue(state, action: PayloadAction<string>) {
      return state.filter((item) => item.id !== action.payload)
    },
    clearQueue() {
      return []
    },
    persianLoading(state, action: PayloadAction<string | { surface: string; sentence?: string | null }>) {
      const surface = typeof action.payload === 'string' ? action.payload : action.payload.surface
      const sentence = typeof action.payload === 'string' ? undefined : action.payload.sentence
      const exact =
        sentence === undefined
          ? undefined
          : state.find(
              (entry) =>
                entry.surface.toLowerCase() === surface.toLowerCase() && entry.sentence === sentence,
            )
      // Sentence-bound when one is given: a miss must never poke another
      // sentence's row (only the legacy string payload keeps surface-only).
      const item =
        sentence === undefined
          ? state.find((entry) => entry.surface.toLowerCase() === surface.toLowerCase())
          : exact
      if (item && item.persianStatus !== 'ready') item.persianStatus = 'loading'
    },
    persianReady(state, action: PayloadAction<{ surface: string; persian: string; persianNote?: string | null; sentence?: string | null }>) {
      const exact =
        action.payload.sentence === undefined || action.payload.sentence === null
          ? undefined
          : state.find(
              (entry) =>
                entry.surface.toLowerCase() === action.payload.surface.toLowerCase() &&
                entry.sentence === action.payload.sentence,
            )
      // Sentence-bound when one is given; only the legacy no-sentence payload
      // falls back to the first row with that surface.
      const item =
        action.payload.sentence === undefined || action.payload.sentence === null
          ? state.find(
              (entry) => entry.surface.toLowerCase() === action.payload.surface.toLowerCase(),
            )
          : exact
      if (item) {
        item.persian = action.payload.persian
        item.persianNote = action.payload.persianNote ?? null
        if (action.payload.sentence !== undefined) item.persianSentence = action.payload.sentence
        item.persianStatus = 'ready'
      }
    },
    persianFailed(state, action: PayloadAction<string | { surface: string; sentence?: string | null }>) {
      const surface = typeof action.payload === 'string' ? action.payload : action.payload.surface
      const sentence = typeof action.payload === 'string' ? undefined : action.payload.sentence
      const exact =
        sentence === undefined
          ? undefined
          : state.find(
              (entry) =>
                entry.surface.toLowerCase() === surface.toLowerCase() && entry.sentence === sentence,
            )
      const item =
        sentence === undefined
          ? state.find((entry) => entry.surface.toLowerCase() === surface.toLowerCase())
          : exact
      if (item && item.persianStatus !== 'ready') item.persianStatus = 'failed'
    },
  },
})

export const { enqueue, dequeue, clearQueue, persianLoading, persianReady, persianFailed } =
  queueSlice.actions
export const queueReducer = queueSlice.reducer

/** Local mirror so the queue survives a reload. */
export function persistQueue(queue: QueueItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(queue))
  } catch {
    /* private mode: the queue simply does not survive a refresh */
  }
}
