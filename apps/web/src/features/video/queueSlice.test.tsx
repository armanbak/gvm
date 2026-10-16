import { describe, expect, it, vi } from 'vitest'
import { configureStore } from '@reduxjs/toolkit'
import { clearQueue, dequeue, enqueue, persianFailed, persianLoading, persianReady, persistQueue, queueReducer, MAX_QUEUE_ITEMS, QUEUE_STORAGE_KEY } from './queueSlice'

function item(surface: string) {
  return {
    surface,
    sentence: 'Ein Satz.',
    videoId: 'dQw4w9WgXcQ',
    videoTitle: 'T',
    time: 1,
    groupId: null,
    categoryId: null,
  }
}

describe('videoQueue', () => {
  it('enqueues words with generated ids', () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue(item('Haus')))
    const queue = store.getState().videoQueue
    expect(queue).toHaveLength(1)
    expect(queue[0]?.surface).toBe('Haus')
    expect(queue[0]?.id).toBeTruthy()
  })

  it('dedupes case-insensitively and caps at the absolute limit', () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue(item('Haus')))
    store.dispatch(enqueue(item('haus')))
    expect(store.getState().videoQueue).toHaveLength(1)
    for (let i = 0; i < MAX_QUEUE_ITEMS + 5; i += 1) store.dispatch(enqueue(item(`Wort${i}`)))
    // The user-facing limit lives in settings and is enforced at queue time;
    // the slice only guards the absolute safety cap.
    expect(store.getState().videoQueue).toHaveLength(MAX_QUEUE_ITEMS)
  })

  it('tracks instant-lookup Persian meanings by surface', () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue(item('Haus')))
    store.dispatch(persianLoading('haus'))
    expect(store.getState().videoQueue[0]?.persianStatus).toBe('loading')
    store.dispatch(persianReady({ surface: 'HAUS', persian: 'خانه', persianNote: 'یادداشت', sentence: 'Ein Satz.' }))
    expect(store.getState().videoQueue[0]?.persianStatus).toBe('ready')
    expect(store.getState().videoQueue[0]?.persian).toBe('خانه')
    expect(store.getState().videoQueue[0]?.persianNote).toBe('یادداشت')
    expect(store.getState().videoQueue[0]?.persianSentence).toBe('Ein Satz.')
    // A ready meaning is never overwritten by a later failure.
    store.dispatch(persianFailed('Haus'))
    expect(store.getState().videoQueue[0]?.persianStatus).toBe('ready')
  })

  it('keeps sentence-bound meanings apart', () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue({ ...item('Bank'), sentence: 'Die Bank ist aus Holz.' }))
    store.dispatch(enqueue({ ...item('Bank'), sentence: 'Ich sitze auf der Bank.' }))

    // A meaning for the second sentence must not touch the first row.
    store.dispatch(
      persianReady({ surface: 'Bank', persian: 'بانک', sentence: 'Ich sitze auf der Bank.' }),
    )
    const [first, second] = store.getState().videoQueue
    expect(first?.persianStatus).toBe('idle')
    expect(first?.persian).toBeNull()
    expect(second?.persianStatus).toBe('ready')
    expect(second?.persian).toBe('بانک')

    // Loading/failed for an unqueued sentence are no-ops, never a wrong row.
    store.dispatch(persianLoading({ surface: 'Bank', sentence: 'Kein solcher Satz.' }))
    store.dispatch(persianFailed({ surface: 'Bank', sentence: 'Kein solcher Satz.' }))
    expect(store.getState().videoQueue.map((entry) => entry.persianStatus)).toEqual([
      'idle',
      'ready',
    ])
  })

  it('removes single items and clears the rest', () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue(item('Haus')))
    store.dispatch(enqueue(item('Baum')))
    const id = store.getState().videoQueue[0]!.id
    store.dispatch(dequeue(id))
    expect(store.getState().videoQueue.map((entry) => entry.surface)).toEqual(['Baum'])
    store.dispatch(clearQueue())
    expect(store.getState().videoQueue).toEqual([])
  })

  it('persists the queue across reloads', async () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue(item('Haus')))
    persistQueue(store.getState().videoQueue)
    const stored = JSON.parse(localStorage.getItem(QUEUE_STORAGE_KEY) ?? '[]') as { surface: string }[]
    expect(stored.map((entry) => entry.surface)).toEqual(['Haus'])
    // A fresh module read picks the stored items back up.
    vi.resetModules()
    const fresh = await import('./queueSlice')
    const reloaded = configureStore({ reducer: { videoQueue: fresh.queueReducer } })
    expect(reloaded.getState().videoQueue.map((entry) => entry.surface)).toEqual(['Haus'])
  })
})
