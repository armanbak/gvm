import { createSlice, type PayloadAction } from '@reduxjs/toolkit'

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
}

const STORAGE_KEY = 'wortschatz.videoQueue.v1'
/** Exported for tests: the localStorage key mirroring the queue. */
export const QUEUE_STORAGE_KEY = STORAGE_KEY
export const MAX_QUEUE_ITEMS = 20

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
      const { surface } = action.payload
      if (state.some((item) => item.surface.toLowerCase() === surface.toLowerCase())) return
      state.push({ ...action.payload, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` })
    },
    dequeue(state, action: PayloadAction<string>) {
      return state.filter((item) => item.id !== action.payload)
    },
    clearQueue() {
      return []
    },
  },
})

export const { enqueue, dequeue, clearQueue } = queueSlice.actions
export const queueReducer = queueSlice.reducer

/** Local mirror so the queue survives a reload. */
export function persistQueue(queue: QueueItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(queue))
  } catch {
    /* private mode: the queue simply does not survive a refresh */
  }
}
