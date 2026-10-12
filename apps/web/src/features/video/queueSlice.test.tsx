import { describe, expect, it, vi } from 'vitest'
import { configureStore } from '@reduxjs/toolkit'
import { clearQueue, dequeue, enqueue, persistQueue, queueReducer, QUEUE_STORAGE_KEY } from './queueSlice'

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

  it('dedupes case-insensitively and caps at twenty', () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue(item('Haus')))
    store.dispatch(enqueue(item('haus')))
    expect(store.getState().videoQueue).toHaveLength(1)
    for (let i = 0; i < 25; i += 1) store.dispatch(enqueue(item(`Wort${i}`)))
    expect(store.getState().videoQueue).toHaveLength(20)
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
