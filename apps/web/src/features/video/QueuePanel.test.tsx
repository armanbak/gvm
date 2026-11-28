import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { queueReducer, type QueueItem } from './queueSlice'
import { RESULTS_STORAGE_KEY } from './queueResults'
import { QueuePanel } from './QueuePanel'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function requestUrl(input: FetchArgs[0]): string {
  return input instanceof Request ? input.url : String(input)
}

const AI_WORD = {
  lemma: 'Haus',
  type: 'noun',
  cefrLevel: null,
  details: { article: 'das', plural: 'Häuser' },
  meanings: [
    {
      isMain: true,
      persian: 'خانه',
      persianNote: null,
      germanExplanation: 'Ein Gebäude, in dem Menschen wohnen.',
      preposition: null,
      prepositionCase: null,
      similarWords: [],
      examples: [{ de: 'Das Haus ist groß.' }, { de: 'Die Häuser in der Straße sind alt.' }],
    },
  ],
  needsReview: false,
  reviewNote: null,
}

let aiCalls: string[]
let aiBodies: {
  task?: string
  words?: string[]
  contexts?: string[]
  cues?: string[]
  model?: string
  formHints?: boolean
  batchIndex?: number
  batchCount?: number
  keyOffset?: number
}[]

function item(surface: string, index: number, extra: Partial<QueueItem> = {}): QueueItem {
  return {
    id: `q${index}`,
    surface,
    sentence: 'Ein Satz.',
    videoId: 'dQw4w9WgXcQ',
    videoTitle: 'T',
    time: 1,
    groupId: null,
    categoryId: null,
    ...extra,
  }
}

function renderPanel(items: QueueItem[], settingsOverride: Partial<Settings> = {}) {
  const store = configureStore({
    reducer: {
      settings: settingsReducer,
      videoQueue: queueReducer,
      [apiSlice.reducerPath]: apiSlice.reducer,
    },
    preloadedState: {
      settings: { ...DEFAULT_SETTINGS, ...settingsOverride },
      videoQueue: items,
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter>
        <QueuePanel />
      </MemoryRouter>
    </Provider>,
  )
  return store
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  localStorage.clear()
  aiCalls = []
  aiBodies = []
  fetchMock.mockImplementation(async (input, init) => {
    const request = input instanceof Request ? input : new Request(String(input), init)
    const url = requestUrl(input)
    const method = init?.method ?? request.method
    if (url.includes('/api/ai') && method === 'POST') {
      aiCalls.push(url)
      const body = (await request.json()) as (typeof aiBodies)[number]
      aiBodies.push(body)
      // Echo every requested word back as its own entry, like the worker would.
      const words = (body.words ?? ['Haus']).map((lemma) => ({ ...AI_WORD, lemma }))
      return jsonResponse({ words })
    }
    return jsonResponse({})
  })
})

describe('QueuePanel auto-fetch', () => {
  it('shows queued words without any Persian text', () => {
    renderPanel([
      item('Haus', 1, { persian: 'خانه', persianStatus: 'ready' }),
      item('Baum', 2, { persianStatus: 'loading' }),
    ])

    expect(screen.getByText('Haus')).toBeInTheDocument()
    expect(screen.getByText('Baum')).toBeInTheDocument()
    expect(screen.queryByText('خانه')).toBeNull()
    expect(screen.queryByText(/Looking up the Persian meaning/)).toBeNull()
  })

  it('shows the recognised phrase as the entry and the tapped word as its origin', () => {
    renderPanel([
      item('Angst', 1, { persianLemma: 'Angst vor' }),
      item('fange', 2, { infinitive: 'anfangen', particle: 'an' }),
      item('warte', 3, { persianLemma: 'warten auf' }),
    ])

    expect(screen.getByText('Angst vor')).toBeInTheDocument()
    expect(screen.getByText('Angst')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Remove Angst vor from the queue' }),
    ).toBeInTheDocument()

    // Legacy rows keep the tap-time split spelling under the recognised unit.
    expect(screen.getByText('anfangen')).toBeInTheDocument()
    expect(screen.getByText('fange … an')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Remove anfangen from the queue' }),
    ).toBeInTheDocument()

    expect(screen.getByText('warten auf')).toBeInTheDocument()
    expect(screen.getByText('warte')).toBeInTheDocument()
  })

  it('lists the tapped word and the recognised phrase as separate entries', () => {
    renderPanel([item('Angst', 1), item('Angst vor', 2, { persianLemma: 'Angst vor' })])

    expect(screen.getByText('Angst')).toBeInTheDocument()
    expect(screen.getByText('Angst vor')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove Angst from the queue' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Remove Angst vor from the queue' }),
    ).toBeInTheDocument()
  })

  it('collapses the queue list and expands it again', () => {
    renderPanel([item('Haus', 1), item('Baum', 2)])

    expect(screen.getByText('Haus')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse queue' }))
    expect(screen.queryByText('Haus')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Look up all 2' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Expand queue' }))
    expect(screen.getByText('Haus')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Look up all 2' })).toBeInTheDocument()
  })

  it('auto-fetches complete entries once the batch fills', async () => {
    renderPanel([item('Haus', 1), item('Baum', 2), item('Wasser', 3)], {
      autoFetchBatchSize: 3,
    })

    expect(await screen.findByRole('button', { name: 'Save 3 words' })).toBeInTheDocument()
    // One batched `generate` request, not one per word.
    expect(aiCalls).toHaveLength(1)
    expect(aiBodies[0]).toMatchObject({
      task: 'generate',
      words: ['Haus', 'Baum', 'Wasser'],
      contexts: ['Ein Satz.', 'Ein Satz.', 'Ein Satz.'],
      cues: ['Ein Satz.', 'Ein Satz.', 'Ein Satz.'],
      model: 'gemini-3.5-flash-lite',
      formHints: true,
      batchIndex: 0,
      batchCount: 1,
    })
    expect(typeof aiBodies[0]?.keyOffset).toBe('number')
  })

  it('looks up the form the instant answer recognised', async () => {
    renderPanel(
      [
        item('fange', 1, { persianLemma: 'anfangen' }),
        item('warte', 2, { persianLemma: 'warten auf' }),
        item('Angst', 3, { persianLemma: 'Angst vor' }),
      ],
      { autoFetchBatchSize: 3 },
    )

    expect(await screen.findByRole('button', { name: 'Save 3 words' })).toBeInTheDocument()
    expect(aiBodies[0]).toMatchObject({
      task: 'generate',
      words: ['anfangen', 'warten auf', 'Angst vor'],
      // Recognition is always on for queue entries, without the old setting.
      formHints: true,
    })
  })

  it('falls back to the clicked word when no form was recognised', async () => {
    renderPanel([item('fange', 1), item('fange', 2, { infinitive: 'anfangen' }), item('Haus', 3)], {
      autoFetchBatchSize: 3,
    })

    expect(await screen.findByRole('button', { name: 'Save 3 words' })).toBeInTheDocument()
    expect(aiBodies[0]?.words).toEqual(['fange', 'anfangen', 'Haus'])
  })

  it('sends each word its exact tapped line next to the wider context', async () => {
    renderPanel(
      [
        item('Haus', 1, { sentence: 'Ein Satz. Noch einer.', cue: 'Ein Satz.' }),
        item('Baum', 2, { sentence: 'Zwei Sätze.', cue: 'Zwei Sätze.' }),
        item('Wasser', 3, { sentence: 'Drei Sätze.', cue: 'Drei Sätze.' }),
      ],
      { autoFetchBatchSize: 3 },
    )

    expect(await screen.findByRole('button', { name: 'Save 3 words' })).toBeInTheDocument()
    expect(aiBodies[0]).toMatchObject({
      contexts: ['Ein Satz. Noch einer.', 'Zwei Sätze.', 'Drei Sätze.'],
      cues: ['Ein Satz.', 'Zwei Sätze.', 'Drei Sätze.'],
    })
  })

  it('waits until the batch fills', async () => {
    renderPanel([item('Haus', 1), item('Baum', 2)], { autoFetchBatchSize: 3 })

    // Manual lookup stays available for whatever is queued.
    expect(screen.getByRole('button', { name: 'Look up all 2' })).toBeInTheDocument()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100))
    })
    expect(aiCalls).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /Save \d+ words/ })).toBeNull()
  })

  it('leaves queued meanings manual when auto-fetch is off', async () => {
    renderPanel([item('Haus', 1), item('Baum', 2), item('Wasser', 3)], {
      autoFetchMeanings: false,
      autoFetchBatchSize: 3,
    })

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100))
    })
    expect(aiCalls).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /Save \d+ words/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Look up all 3' }))
    expect(await screen.findByRole('button', { name: 'Save 3 words' })).toBeInTheDocument()
    expect(aiCalls).toHaveLength(1)
  })

  it('fetches leftovers in a second batch', async () => {
    renderPanel(
      [
        item('Haus', 1),
        item('Baum', 2),
        item('Wasser', 3),
        item('Auto', 4),
        item('Fünf', 5),
        item('Sechs', 6),
      ],
      { autoFetchBatchSize: 3 },
    )

    expect(await screen.findByRole('button', { name: 'Save 6 words' })).toBeInTheDocument()
    // Two auto-fetch runs of three words, one request each.
    expect(aiCalls).toHaveLength(2)
    expect(aiBodies).toHaveLength(2)
  })

  it('skips words that already failed instead of looping', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      const url = requestUrl(input)
      const method = init?.method ?? request.method
      if (url.includes('/api/ai') && method === 'POST') {
        aiCalls.push(url)
        return jsonResponse({ error: 'busy' }, 502)
      }
      return jsonResponse({})
    })
    renderPanel([item('Haus', 1), item('Baum', 2), item('Wasser', 3)], {
      autoFetchBatchSize: 3,
    })

    expect(await screen.findByText('3 words missed')).toBeInTheDocument()
    const callsAfterFirstRun = aiCalls.length
    expect(callsAfterFirstRun).toBe(1)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100))
    })
    // Failures wait for the manual retry; the effect must not loop on them.
    expect(aiCalls).toHaveLength(callsAfterFirstRun)
  })

  it('chunks manual lookups by the AI batch size with one shared key offset', async () => {
    renderPanel([item('Haus', 1), item('Baum', 2), item('Wasser', 3), item('Auto', 4)], {
      autoFetchBatchSize: 10,
      aiBatchSize: 2,
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100))
    })
    expect(aiCalls).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'Look up all 4' }))
    expect(await screen.findByRole('button', { name: 'Save 4 words' })).toBeInTheDocument()
    expect(aiCalls).toHaveLength(2)
    expect(aiBodies.map((body) => body.words)).toEqual([
      ['Haus', 'Baum'],
      ['Wasser', 'Auto'],
    ])
    expect(aiBodies[0]).toMatchObject({ batchIndex: 0, batchCount: 2 })
    expect(aiBodies[1]).toMatchObject({ batchIndex: 1, batchCount: 2 })
    expect(aiBodies[0]?.keyOffset).toBe(aiBodies[1]?.keyOffset)
  })

  it('sends the stored separable infinitive instead of the tapped surface', async () => {
    renderPanel(
      [
        item('fange', 1, {
          sentence: 'Ich fange morgen an',
          cue: 'Ich fange morgen an',
          infinitive: 'anfangen',
          particle: 'an',
        }),
      ],
      { autoFetchBatchSize: 10 },
    )

    fireEvent.click(screen.getByRole('button', { name: 'Look up all 1' }))
    expect(await screen.findByRole('button', { name: 'Save 1 word' })).toBeInTheDocument()
    expect(aiBodies[0]?.words).toEqual(['anfangen'])
    expect(aiBodies[0]?.contexts).toEqual(['Ich fange morgen an'])
  })

  it('restores cached meanings after a refresh without refetching', async () => {
    const items = [item('Haus', 1), item('Baum', 2)]
    localStorage.setItem(
      RESULTS_STORAGE_KEY,
      JSON.stringify(
        items.map((entry) => ({ item: entry, word: { ...AI_WORD, lemma: entry.surface } })),
      ),
    )
    renderPanel(items, { autoFetchBatchSize: 10 })

    expect(await screen.findByRole('button', { name: 'Save 2 words' })).toBeInTheDocument()
    expect(aiCalls).toHaveLength(0)
  })

  it('keeps save available while the meanings list is collapsed', async () => {
    const items = [item('Haus', 1), item('Baum', 2)]
    localStorage.setItem(
      RESULTS_STORAGE_KEY,
      JSON.stringify(
        items.map((entry) => ({ item: entry, word: { ...AI_WORD, lemma: entry.surface } })),
      ),
    )
    renderPanel(items, { autoFetchBatchSize: 10 })

    expect(await screen.findByRole('button', { name: 'Save 2 words' })).toBeInTheDocument()
    expect(screen.getAllByText('Ein Gebäude, in dem Menschen wohnen.')).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Collapse meanings' }))
    // The list folds away, but saving stays one click away at the top.
    expect(screen.getByRole('button', { name: 'Save 2 words' })).toBeInTheDocument()
    expect(screen.queryAllByText('Ein Gebäude, in dem Menschen wohnen.')).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'Expand meanings' }))
    expect(screen.getByRole('button', { name: 'Save 2 words' })).toBeInTheDocument()
    expect(screen.getAllByText('Ein Gebäude, in dem Menschen wohnen.')).toHaveLength(2)
  })

  it('drops cached meanings once their words are saved', async () => {
    const items = [item('Haus', 1), item('Baum', 2)]
    localStorage.setItem(
      RESULTS_STORAGE_KEY,
      JSON.stringify(
        items.map((entry) => ({ item: entry, word: { ...AI_WORD, lemma: entry.surface } })),
      ),
    )
    renderPanel(items, { autoFetchBatchSize: 10 })

    fireEvent.click(await screen.findByRole('button', { name: 'Save 2 words' }))
    await waitFor(() => {
      expect(localStorage.getItem(RESULTS_STORAGE_KEY)).toBe('[]')
    })
    expect(screen.queryByRole('button', { name: 'Save 2 words' })).toBeNull()
  })

  it('saves one word when two results share a lemma', async () => {
    const items = [item('Haus', 1), item('Häuser', 2, { sentence: 'Die Häuser sind alt.' })]
    localStorage.setItem(
      RESULTS_STORAGE_KEY,
      JSON.stringify([
        { item: items[0], word: { ...AI_WORD, lemma: 'Haus' } },
        // The model may repeat the article in the lemma; identity ignores it.
        { item: items[1], word: { ...AI_WORD, lemma: 'das Haus' } },
      ]),
    )
    const posted: unknown[] = []
    fetchMock.mockImplementation(async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      const url = requestUrl(input)
      const method = init?.method ?? request.method
      if (url.includes('/api/import/existing')) return jsonResponse({ words: [] })
      if (url.endsWith('/api/words') && method === 'POST') {
        posted.push(await request.json())
        return jsonResponse({ word: {} }, 201)
      }
      return jsonResponse({})
    })
    const store = renderPanel(items, { autoFetchBatchSize: 10 })

    fireEvent.click(await screen.findByRole('button', { name: 'Save 2 words' }))

    expect(await screen.findByText('Saved 1 word; skipped 1 duplicate lemma.')).toBeInTheDocument()
    expect(posted).toHaveLength(1)
    expect(store.getState().videoQueue).toHaveLength(0)
  })

  it('skips a lemma that is already in the library', async () => {
    const items = [item('Haus', 1), item('Baum', 2)]
    localStorage.setItem(
      RESULTS_STORAGE_KEY,
      JSON.stringify(
        items.map((entry) => ({ item: entry, word: { ...AI_WORD, lemma: entry.surface } })),
      ),
    )
    const posted: { word?: { lemma?: string } }[] = []
    fetchMock.mockImplementation(async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      const url = requestUrl(input)
      const method = init?.method ?? request.method
      if (url.includes('/api/import/existing')) {
        return jsonResponse({
          words: [{ id: 'w1', key: 'noun|haus|das', lemma: 'Haus' }],
        })
      }
      if (url.endsWith('/api/words') && method === 'POST') {
        posted.push((await request.json()) as { word?: { lemma?: string } })
        return jsonResponse({ word: {} }, 201)
      }
      return jsonResponse({})
    })
    const store = renderPanel(items, { autoFetchBatchSize: 10 })

    fireEvent.click(await screen.findByRole('button', { name: 'Save 2 words' }))

    expect(await screen.findByText('Saved 1 word; skipped 1 duplicate lemma.')).toBeInTheDocument()
    expect(posted).toHaveLength(1)
    expect(posted[0]?.word?.lemma).toBe('Baum')
    expect(store.getState().videoQueue).toHaveLength(0)
  })

  it('does not save an explained word whose lemma is already in the library', async () => {
    const posted: unknown[] = []
    fetchMock.mockImplementation(async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      const url = requestUrl(input)
      const method = init?.method ?? request.method
      if (url.includes('/api/import/existing')) {
        return jsonResponse({
          words: [{ id: 'w1', key: 'noun|haus|das', lemma: 'Haus' }],
        })
      }
      if (url.includes('/api/ai') && method === 'POST') {
        return jsonResponse({ words: [{ ...AI_WORD, lemma: 'Haus' }] })
      }
      if (url.endsWith('/api/words') && method === 'POST') {
        posted.push(await request.json())
        return jsonResponse({ word: {} }, 201)
      }
      return jsonResponse({})
    })
    const store = renderPanel([item('Haus', 1)], { autoFetchBatchSize: 10 })

    fireEvent.click(screen.getByRole('button', { name: 'Explain' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Generate' }))
    expect(await within(dialog).findByText('Haus')).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Save to library' }))

    expect(
      await screen.findByText('“Haus” is already in your library — skipped.'),
    ).toBeInTheDocument()
    expect(posted).toHaveLength(0)
    expect(store.getState().videoQueue).toHaveLength(0)
  })

  it('still saves when the library duplicate check fails', async () => {
    const items = [item('Haus', 1), item('Baum', 2)]
    localStorage.setItem(
      RESULTS_STORAGE_KEY,
      JSON.stringify(
        items.map((entry) => ({ item: entry, word: { ...AI_WORD, lemma: entry.surface } })),
      ),
    )
    let created = 0
    fetchMock.mockImplementation(async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      const url = requestUrl(input)
      const method = init?.method ?? request.method
      if (url.includes('/api/import/existing')) return jsonResponse({ error: 'offline' }, 500)
      if (url.endsWith('/api/words') && method === 'POST') {
        created += 1
        return jsonResponse({ word: {} }, 201)
      }
      return jsonResponse({})
    })
    renderPanel(items, { autoFetchBatchSize: 10 })

    fireEvent.click(await screen.findByRole('button', { name: 'Save 2 words' }))

    expect(await screen.findByText('Saved 2 words.')).toBeInTheDocument()
    expect(created).toBe(2)
  })

  it('drops the fetched meaning when its word is removed from the queue', async () => {
    const items = [item('Haus', 1), item('Baum', 2)]
    localStorage.setItem(
      RESULTS_STORAGE_KEY,
      JSON.stringify(
        items.map((entry) => ({ item: entry, word: { ...AI_WORD, lemma: entry.surface } })),
      ),
    )
    renderPanel(items, { autoFetchBatchSize: 10 })
    expect(await screen.findByRole('button', { name: 'Save 2 words' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Remove Haus from the queue' }))
    expect(await screen.findByRole('button', { name: 'Save 1 word' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save 2 words' })).toBeNull()
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem(RESULTS_STORAGE_KEY) ?? '[]') as {
        item: { id: string }
      }[]
      expect(stored.map((entry) => entry.item.id)).toEqual(['q2'])
    })
    expect(aiCalls).toHaveLength(0)
  })

  it('discards one fetched meaning while keeping its word queued', async () => {
    const items = [item('Haus', 1), item('Baum', 2)]
    localStorage.setItem(
      RESULTS_STORAGE_KEY,
      JSON.stringify(
        items.map((entry) => ({ item: entry, word: { ...AI_WORD, lemma: entry.surface } })),
      ),
    )
    renderPanel(items, { autoFetchBatchSize: 10 })
    expect(await screen.findByRole('button', { name: 'Save 2 words' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Discard meaning for Haus' }))
    expect(await screen.findByRole('button', { name: 'Save 1 word' })).toBeInTheDocument()
    // Both words stay queued for a manual retry.
    expect(screen.getByRole('button', { name: 'Remove Haus from the queue' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove Baum from the queue' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Look up all 2' })).toBeInTheDocument()
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem(RESULTS_STORAGE_KEY) ?? '[]') as {
        item: { id: string }
      }[]
      expect(stored.map((entry) => entry.item.id)).toEqual(['q2'])
    })
    // Clearing must stick: the auto-fetch skips the discarded word.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100))
    })
    expect(aiCalls).toHaveLength(0)
  })

  it('clears every fetched meaning at once without touching the queue', async () => {
    const items = [item('Haus', 1), item('Baum', 2)]
    localStorage.setItem(
      RESULTS_STORAGE_KEY,
      JSON.stringify(
        items.map((entry) => ({ item: entry, word: { ...AI_WORD, lemma: entry.surface } })),
      ),
    )
    renderPanel(items, { autoFetchBatchSize: 10 })
    expect(await screen.findByRole('button', { name: 'Save 2 words' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear meanings' }))
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Save \d+ words?/ })).toBeNull()
    })
    expect(screen.getByText('Haus')).toBeInTheDocument()
    expect(screen.getByText('Baum')).toBeInTheDocument()
    await waitFor(() => {
      expect(localStorage.getItem(RESULTS_STORAGE_KEY)).toBe('[]')
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100))
    })
    expect(aiCalls).toHaveLength(0)
  })

  it('retries a cleared meaning through an explicit lookup', async () => {
    const items = [item('Haus', 1), item('Baum', 2)]
    localStorage.setItem(
      RESULTS_STORAGE_KEY,
      JSON.stringify(
        items.map((entry) => ({ item: entry, word: { ...AI_WORD, lemma: entry.surface } })),
      ),
    )
    renderPanel(items, { autoFetchBatchSize: 10 })
    expect(await screen.findByRole('button', { name: 'Save 2 words' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear meanings' }))
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Save \d+ words?/ })).toBeNull()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Look up all 2' }))
    expect(await screen.findByRole('button', { name: 'Save 2 words' })).toBeInTheDocument()
    expect(aiCalls).toHaveLength(1)
  })

  it('discards a missed lookup without losing the queued word', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      const url = requestUrl(input)
      const method = init?.method ?? request.method
      if (url.includes('/api/ai') && method === 'POST') {
        aiCalls.push(url)
        return jsonResponse({ error: 'busy' }, 502)
      }
      return jsonResponse({})
    })
    renderPanel([item('Haus', 1), item('Baum', 2), item('Wasser', 3)], {
      autoFetchBatchSize: 3,
    })
    expect(await screen.findByText('3 words missed')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Discard miss for Haus' }))
    expect(await screen.findByText('2 words missed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove Haus from the queue' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear misses' }))
    await waitFor(() => {
      expect(screen.queryByText(/words? missed/)).toBeNull()
    })
    const callsAfterClear = aiCalls.length
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100))
    })
    expect(aiCalls).toHaveLength(callsAfterClear)
  })

  it('names the recognised phrase in the miss list', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      const url = requestUrl(input)
      const method = init?.method ?? request.method
      if (url.includes('/api/ai') && method === 'POST') {
        aiCalls.push(url)
        return jsonResponse({ error: 'busy' }, 502)
      }
      return jsonResponse({})
    })
    renderPanel([item('Angst', 1, { persianLemma: 'Angst vor' })])
    fireEvent.click(screen.getByRole('button', { name: 'Look up all 1' }))

    expect(await screen.findByText('1 word missed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Discard miss for Angst vor' })).toBeInTheDocument()
  })
})
