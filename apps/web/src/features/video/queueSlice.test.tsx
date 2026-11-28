import { beforeEach, describe, expect, it, vi } from 'vitest'
import { configureStore } from '@reduxjs/toolkit'
import {
  clearQueue,
  clearVideoQueue,
  dequeue,
  enqueue,
  persianFailed,
  persianLoading,
  persianReady,
  persistQueue,
  queueForVideo,
  queueReducer,
  queueStorageKey,
  MAX_QUEUE_ITEMS,
  QUEUE_INDEX_STORAGE_KEY,
} from './queueSlice'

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
  beforeEach(() => localStorage.clear())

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

  it('keeps the tapped word and the recognised phrase as separate rows', () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue(item('Angst')))
    store.dispatch(
      persianReady({
        surface: 'Angst',
        persian: 'ترس',
        lemma: 'Angst vor',
        sentence: 'Ein Satz.',
      }),
    )

    const queue = store.getState().videoQueue
    expect(queue.map((entry) => entry.surface)).toEqual(['Angst', 'Angst vor'])
    // The word row keeps waiting for its own meaning; the phrase row carries
    // the instant answer.
    expect(queue[0]).toMatchObject({ persianStatus: 'idle', persian: null })
    expect(queue[0]?.persianLemma).toBeUndefined()
    expect(queue[1]).toMatchObject({
      persianStatus: 'ready',
      persian: 'ترس',
      persianLemma: 'Angst vor',
    })
  })

  it('adds the phrase when a dependent word resolves to it', () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue(item('vor')))
    store.dispatch(
      persianReady({
        surface: 'vor',
        persian: 'ترس',
        lemma: 'Angst vor',
        sentence: 'Ein Satz.',
      }),
    )

    // The tapped "vor" stays its own row; the recognised "Angst vor" arrives
    // next to it even though the head word was never tapped.
    const queue = store.getState().videoQueue
    expect(queue.map((entry) => entry.surface)).toEqual(['vor', 'Angst vor'])
    expect(queue[0]).toMatchObject({ persianStatus: 'idle', persian: null })
    expect(queue[1]).toMatchObject({
      persianStatus: 'ready',
      persian: 'ترس',
      persianLemma: 'Angst vor',
    })
  })

  it('dedupes word and phrase rows by their exact surface', () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue(item('Angst')))
    store.dispatch(enqueue(item('Angst')))
    expect(store.getState().videoQueue).toHaveLength(1)

    // A phrase word is a separate entry from the phrase itself.
    store.dispatch(enqueue(item('vor')))
    expect(store.getState().videoQueue.map((entry) => entry.surface)).toEqual(['Angst', 'vor'])
  })

  it('does not add a phrase row after its word row was removed', () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue(item('Angst')))
    const id = store.getState().videoQueue[0]!.id
    store.dispatch(dequeue(id))
    store.dispatch(
      persianReady({
        surface: 'Angst',
        persian: 'ترس',
        lemma: 'Angst vor',
        sentence: 'Ein Satz.',
      }),
    )
    expect(store.getState().videoQueue).toHaveLength(0)
  })

  it('respects the queue limit when a late answer adds the phrase row', () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue(item('Angst')))
    store.dispatch(
      persianReady({
        surface: 'Angst',
        persian: 'ترس',
        lemma: 'Angst vor',
        sentence: 'Ein Satz.',
        queueLimit: 1,
      }),
    )
    expect(store.getState().videoQueue.map((entry) => entry.surface)).toEqual(['Angst'])
  })

  it('tracks instant-lookup Persian meanings by surface', () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue(item('Haus')))
    store.dispatch(persianLoading('haus'))
    expect(store.getState().videoQueue[0]?.persianStatus).toBe('loading')
    store.dispatch(
      persianReady({
        surface: 'HAUS',
        persian: 'خانه',
        persianNote: 'یادداشت',
        sentence: 'Ein Satz.',
      }),
    )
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

  it('tracks which model produced a queued meaning', () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue(item('Haus')))
    store.dispatch(
      persianLoading({
        surface: 'Haus',
        sentence: 'Ein Satz.',
        model: 'gemini-3.5-flash-lite',
      }),
    )
    store.dispatch(
      persianReady({
        surface: 'Haus',
        persian: 'خانه',
        sentence: 'Ein Satz.',
        model: 'gemini-3.5-flash-lite',
      }),
    )
    expect(store.getState().videoQueue[0]?.persianModel).toBe('gemini-3.5-flash-lite')

    // Switching models turns the old answer into a loading row, so a tap asks
    // the new model instead of reusing the old answer.
    store.dispatch(
      persianLoading({
        surface: 'Haus',
        sentence: 'Ein Satz.',
        model: 'gemini-3.8-flash',
      }),
    )
    expect(store.getState().videoQueue[0]?.persianStatus).toBe('loading')
    expect(store.getState().videoQueue[0]?.persianModel).toBe('gemini-3.8-flash')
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

  it('persists each video in its own bucket across reloads', async () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue(item('Haus')))
    persistQueue(store.getState().videoQueue)

    const index = JSON.parse(localStorage.getItem(QUEUE_INDEX_STORAGE_KEY) ?? '[]') as string[]
    expect(index).toEqual(['yt:dQw4w9WgXcQ'])
    const stored = JSON.parse(localStorage.getItem(queueStorageKey('yt:dQw4w9WgXcQ')) ?? '[]') as {
      surface: string
    }[]
    expect(stored.map((entry) => entry.surface)).toEqual(['Haus'])

    // A fresh module read picks the stored items back up.
    vi.resetModules()
    const fresh = await import('./queueSlice')
    const reloaded = configureStore({ reducer: { videoQueue: fresh.queueReducer } })
    expect(reloaded.getState().videoQueue.map((entry) => entry.surface)).toEqual(['Haus'])
  })

  it('drops old transcript-prefetched rows on reload', async () => {
    const key = 'yt:dQw4w9WgXcQ'
    localStorage.setItem(QUEUE_INDEX_STORAGE_KEY, JSON.stringify([key]))
    localStorage.setItem(
      queueStorageKey(key),
      JSON.stringify([
        { ...item('Haus'), id: 'stale-1', videoKey: key, prefetched: true },
        { ...item('Baum'), id: 'kept-1', videoKey: key },
      ]),
    )

    vi.resetModules()
    const fresh = await import('./queueSlice')
    const store = configureStore({ reducer: { videoQueue: fresh.queueReducer } })
    expect(
      fresh.queueForVideo(store.getState().videoQueue, key).map((entry) => entry.surface),
    ).toEqual(['Baum'])
  })

  it('keeps queues isolated per video and clears only the selected one', () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    store.dispatch(enqueue({ ...item('Haus'), videoKey: 'yt:first' }))
    store.dispatch(enqueue({ ...item('Baum'), videoKey: 'yt:second' }))

    expect(queueForVideo(store.getState().videoQueue, 'yt:first').map((e) => e.surface)).toEqual([
      'Haus',
    ])
    expect(queueForVideo(store.getState().videoQueue, 'yt:second').map((e) => e.surface)).toEqual([
      'Baum',
    ])
    expect(queueForVideo(store.getState().videoQueue, 'yt:missing')).toEqual([])

    store.dispatch(clearVideoQueue('yt:first'))
    expect(store.getState().videoQueue.map((entry) => entry.surface)).toEqual(['Baum'])
  })

  it('migrates the legacy flat queue into per-video buckets', async () => {
    localStorage.setItem(
      'wortschatz.videoQueue.v1',
      JSON.stringify([
        { ...item('Haus'), id: 'legacy-1' },
        { ...item('Baum'), id: 'legacy-2', videoId: 'otherVideo12' },
      ]),
    )
    vi.resetModules()
    const fresh = await import('./queueSlice')
    const store = configureStore({ reducer: { videoQueue: fresh.queueReducer } })

    expect(
      fresh.queueForVideo(store.getState().videoQueue, 'yt:dQw4w9WgXcQ').map((e) => e.surface),
    ).toEqual(['Haus'])
    expect(
      fresh.queueForVideo(store.getState().videoQueue, 'yt:otherVideo12').map((e) => e.surface),
    ).toEqual(['Baum'])
    expect(localStorage.getItem('wortschatz.videoQueue.v1')).toBeNull()
    expect(localStorage.getItem(fresh.queueStorageKey('yt:dQw4w9WgXcQ'))).not.toBeNull()
  })
})
