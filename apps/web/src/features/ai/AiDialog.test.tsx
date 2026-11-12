import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Word } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { AiDialog } from './AiDialog'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const AI_WORD = {
  lemma: 'Bahnhof',
  type: 'noun',
  cefrLevel: 'A1',
  details: { article: 'der', plural: 'Bahnhöfe' },
  meanings: [
    {
      isMain: true,
      persian: 'ایستگاه',
      germanExplanation: 'Wo Züge halten.',
      examples: [{ de: 'Ich warte am Bahnhof.' }, { de: 'Der Bahnhof ist nah.' }],
    },
  ],
}

const bodyCache = new Map<Request, unknown>()

async function bodyOf(request: Request): Promise<unknown> {
  if (bodyCache.has(request)) return bodyCache.get(request)
  const text = await request.text()
  const parsed = text ? (JSON.parse(text) as unknown) : null
  bodyCache.set(request, parsed)
  return parsed
}

async function callsTo(path: string): Promise<{ method: string; body: unknown }[]> {
  const found: { method: string; body: unknown }[] = []
  for (const [input, init] of fetchMock.mock.calls) {
    const request = input instanceof Request ? input : new Request(String(input), init)
    const method = init?.method ?? request.method
    if (!request.url.includes(path)) continue
    found.push({ method, body: await bodyOf(request) })
  }
  return found
}

function renderDialog(
  props: Partial<Parameters<typeof AiDialog>[0]> = {},
  settings: Partial<typeof DEFAULT_SETTINGS> = {},
) {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
    preloadedState: { settings: { ...DEFAULT_SETTINGS, ...settings } },
  })
  const onOpenChange = vi.fn()
  render(
    <Provider store={store}>
      <AiDialog open onOpenChange={onOpenChange} mode="save" {...props} />
    </Provider>,
  )
  return { onOpenChange }
}

let aiResponse: unknown = { words: [AI_WORD] }
let aiStatus = 200

beforeEach(() => {
  fetchMock.mockReset()
  bodyCache.clear()
  aiResponse = { words: [AI_WORD] }
  aiStatus = 200
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(String(input))
    if (request.method === 'POST' && request.url.includes('/api/ai')) {
      return Promise.resolve(json(aiResponse, aiStatus))
    }
    return Promise.resolve(json({ word: { id: 'w1' } }))
  })
})

describe('AiDialog', () => {
  it('sends the typed words and saves every result', async () => {
    renderDialog()
    expect(screen.getByText('Add words with AI')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('German words or phrases'), {
      target: { value: 'Bahnhof, übermorgen' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    expect(await screen.findByText('Bahnhof')).toBeInTheDocument()
    expect(screen.getByText('ایستگاه')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Save 1 word' }))
    await waitFor(async () => {
      const posts = (await callsTo('/api/words')).filter((c) => c.method === 'POST')
      expect(posts).toHaveLength(1)
      expect(posts[0]?.body).toMatchObject({ sectionIds: [] })
    })

    const ai = await callsTo('/api/ai')
    expect(ai[0]?.body).toMatchObject({
      task: 'generate',
      words: ['Bahnhof', 'übermorgen'],
      model: DEFAULT_SETTINGS.defaultModel,
    })
  })

  it('skips a result whose lemma is already in the library when dedupe is on', async () => {
    const onDuplicatesSkipped = vi.fn<(lemmas: string[]) => void>()
    let created = 0
    fetchMock.mockImplementation(async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      const method = init?.method ?? request.method
      if (request.method === 'POST' && request.url.includes('/api/ai')) {
        return json(aiResponse, aiStatus)
      }
      if (request.url.includes('/api/import/existing')) {
        return json({ words: [{ id: 'w1', key: 'noun|bahnhof|der', lemma: 'Bahnhof' }] })
      }
      if (request.url.endsWith('/api/words') && method === 'POST') {
        created += 1
        return json({ word: { id: 'w1' } }, 201)
      }
      return json({ word: { id: 'w1' } })
    })
    const { onOpenChange } = renderDialog({ dedupeLemmas: true, onDuplicatesSkipped })
    fireEvent.change(screen.getByLabelText('German words or phrases'), {
      target: { value: 'Bahnhof' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    expect(await screen.findByText('Bahnhof')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 word' }))

    await waitFor(() => expect(onDuplicatesSkipped).toHaveBeenCalledWith(['Bahnhof']))
    expect(created).toBe(0)
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it('sends the tapped cue and stores it in the saved sentence note', async () => {
    aiResponse = {
      words: [
        {
          ...AI_WORD,
          lemma: 'Bank',
          details: { article: 'die', plural: 'Bänke' },
          meanings: [
            {
              ...AI_WORD.meanings[0],
              persian: 'بانک',
              germanExplanation: 'Ein Geldinstitut.',
            },
          ],
          contextMeaning: 'نیمکت',
          contextNote: 'مقعد پارک',
        },
      ],
    }
    renderDialog({
      task: 'meaning_for_selection',
      initial: 'Bank',
      context: 'Die Bank ist aus Holz. Ich setze mich.',
      cue: 'Die Bank ist aus Holz.',
    })

    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))
    expect(await screen.findByText('نیمکت')).toBeInTheDocument()

    const ai = await callsTo('/api/ai')
    expect(ai[0]?.body).toMatchObject({
      task: 'meaning_for_selection',
      selection: 'Bank',
      context: 'Die Bank ist aus Holz. Ich setze mich.',
      cue: 'Die Bank ist aus Holz.',
    })

    fireEvent.click(screen.getByRole('button', { name: 'Save 1 word' }))
    await waitFor(async () => {
      const posts = (await callsTo('/api/words')).filter((call) => call.method === 'POST')
      expect(posts).toHaveLength(1)
      expect(posts[0]?.body).toMatchObject({
        word: {
          notes: 'In this sentence: “Die Bank ist aus Holz.” — نیمکت\nمقعد پارک',
        },
      })
    })
  })

  it('files saved words into the current section and says so', async () => {
    renderDialog({ sectionIds: ['s1'], sectionName: 'Station' })
    fireEvent.change(screen.getByLabelText('German words or phrases'), {
      target: { value: 'Bahnhof' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    expect(await screen.findByText('Bahnhof')).toBeInTheDocument()
    expect(screen.getByText('Words will also be filed into Station.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Save 1 word' }))
    await waitFor(async () => {
      const posts = (await callsTo('/api/words')).filter((c) => c.method === 'POST')
      expect(posts).toHaveLength(1)
      expect(posts[0]?.body).toMatchObject({ sectionIds: ['s1'] })
    })
  })

  it('saves every result even when one fails, and names the failure', async () => {
    aiResponse = {
      words: [AI_WORD, { ...AI_WORD, lemma: 'Baum', details: { article: 'der', plural: 'Bäume' } }],
    }
    fetchMock.mockImplementation(async (input) => {
      const request = input instanceof Request ? input : new Request(String(input))
      if (request.method === 'POST' && request.url.includes('/api/ai')) {
        return Promise.resolve(json(aiResponse, aiStatus))
      }
      if (request.method === 'POST' && request.url.includes('/api/words')) {
        const body = (await bodyOf(request)) as { word: { lemma: string } }
        if (body.word.lemma === 'Baum') {
          return Promise.resolve(json({ error: 'Boom', code: 'server' }, 500))
        }
        return Promise.resolve(json({ word: { id: 'w1' } }))
      }
      return Promise.resolve(json({ word: { id: 'w1' } }))
    })
    renderDialog()
    fireEvent.change(screen.getByLabelText('German words or phrases'), {
      target: { value: 'Bahnhof, Baum' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))
    expect(await screen.findByText('Baum')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Save 2 words' }))
    // Both words attempted; the dialog stays open with an explicit report.
    await waitFor(async () => {
      const posts = (await callsTo('/api/words')).filter((c) => c.method === 'POST')
      expect(posts).toHaveLength(2)
    })
    expect(await screen.findByText('Saved 1 of 2 words.')).toBeInTheDocument()
    const statuses = await screen.findAllByRole('status')
    const report = statuses.find((el) => el.textContent?.includes('Baum'))
    expect(report).toBeDefined()
    expect(report).toHaveTextContent('Boom')
  })

  it('shows the server message when the model fails', async () => {
    aiStatus = 502
    aiResponse = { error: 'The AI answer was malformed', code: 'malformed' }
    renderDialog()

    fireEvent.change(screen.getByLabelText('German words or phrases'), {
      target: { value: 'Haus' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The AI answer was malformed')
    expect(screen.queryByRole('button', { name: /Save \d/ })).not.toBeInTheDocument()
  })

  it('lets the editor pick the entry it will use', async () => {
    const onFill = vi.fn<(word: Word) => void>()
    renderDialog({ mode: 'fill', initial: 'Bahnhof', initialType: 'noun', onFill })

    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))
    const card = await screen.findByRole('radio')
    expect(card).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Use this entry' }))
    expect(onFill).toHaveBeenCalledTimes(1)
    expect(onFill.mock.calls[0]?.[0]).toMatchObject({ lemma: 'Bahnhof', type: 'noun' })
  })

  it('does not call the model when the field is empty', async () => {
    renderDialog()
    expect(screen.getByRole('button', { name: 'Generate' })).toBeDisabled()
  })

  it('sends one request for two rapid clicks', async () => {
    let release!: (value: Response) => void
    const gate = new Promise<Response>((resolve) => {
      release = resolve
    })
    fetchMock.mockImplementation((input) => {
      const request = input instanceof Request ? input : new Request(String(input))
      if (request.method === 'POST' && request.url.includes('/api/ai')) return gate
      return Promise.resolve(json({ word: { id: 'w1' } }))
    })
    renderDialog()
    fireEvent.change(screen.getByLabelText('German words or phrases'), {
      target: { value: 'Haus' },
    })
    const button = screen.getByRole('button', { name: 'Generate' })
    fireEvent.click(button)
    fireEvent.click(button)
    // The second click lands while the first is still in flight and must be ignored.
    await waitFor(() => {
      const aiCalls = fetchMock.mock.calls.filter(([input]) => {
        const request = input instanceof Request ? input : new Request(String(input))
        return request.url.includes('/api/ai')
      })
      expect(aiCalls).toHaveLength(1)
    })
    release(json(aiResponse, 200))
    expect(await screen.findByText('Bahnhof')).toBeInTheDocument()
    const ai = await callsTo('/api/ai')
    expect(ai).toHaveLength(1)
  })

  it('shows friendly text plus expandable technical details', async () => {
    aiStatus = 429
    aiResponse = {
      error: 'Usage limit reached for this key/model (requests per minute or day).',
      code: 'quota',
      httpStatus: 429,
      geminiStatus: 'RESOURCE_EXHAUSTED',
      detail: 'Quota exceeded for metric.',
      retryAfterSeconds: 32,
    }
    renderDialog()
    fireEvent.change(screen.getByLabelText('German words or phrases'), {
      target: { value: 'Haus' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Usage limit reached')
    expect(alert).toHaveTextContent('Technical details')
    expect(alert).toHaveTextContent('429')
    expect(alert).toHaveTextContent('RESOURCE_EXHAUSTED')
    expect(alert).toHaveTextContent('Quota exceeded for metric.')
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
  })

  it('splits a long list into batches and retries the missed words', async () => {
    const twelve = Array.from({ length: 12 }, (_, i) => `wort${i + 1}`)
    fetchMock.mockImplementation(async (input) => {
      const request = input instanceof Request ? input : new Request(String(input))
      if (request.method === 'POST' && request.url.includes('/api/ai')) {
        // Realistic partial answer: the first word of each batch comes back.
        const body = (await bodyOf(request)) as { words?: string[] }
        const first = body.words?.[0] ?? 'wort1'
        return Promise.resolve(json({ words: [{ ...AI_WORD, lemma: first }] }))
      }
      return Promise.resolve(json({ word: { id: 'w1' } }))
    })
    renderDialog({}, { aiBatchSize: 5 })
    fireEvent.change(screen.getByLabelText('German words or phrases'), {
      target: { value: twelve.join('\n') },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    // Five per request: 12 words go out as 5 + 5 + 2, never as one big call.
    await waitFor(async () => expect((await callsTo('/api/ai')).length).toBe(3))
    const bodies = (await callsTo('/api/ai')).map(
      (call) => call.body as { words: string[]; batchIndex: number; keyOffset: number },
    )
    expect(bodies[0]?.words).toHaveLength(5)
    expect(bodies[1]?.words).toHaveLength(5)
    expect(bodies[2]?.words).toHaveLength(2)
    // Consecutive batches share one run offset, so each pins a separate key slot.
    expect(bodies[0]).toMatchObject({ batchIndex: 0, batchCount: 3 })
    expect(bodies[1]).toMatchObject({ batchIndex: 1, batchCount: 3 })
    expect(bodies[2]).toMatchObject({ batchIndex: 2, batchCount: 3 })
    expect(typeof bodies[0]?.keyOffset).toBe('number')
    expect(bodies[1]?.keyOffset).toBe(bodies[0]?.keyOffset)
    expect(bodies[2]?.keyOffset).toBe(bodies[0]?.keyOffset)

    // Only the first word of each batch came back, so the other 9 are offered for retry.
    expect(await screen.findByText('9 words did not come back.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry failed words' }))
    await waitFor(async () => expect((await callsTo('/api/ai')).length).toBe(5))
    // Retry appends: the 3 fetched words stay visible alongside the retried ones.
    expect(await screen.findByText('wort1')).toBeInTheDocument()

    // Saving writes every fetched word, including the retried ones.
    fireEvent.click(screen.getByRole('button', { name: 'Save 5 words' }))
    await waitFor(async () => {
      const posts = (await callsTo('/api/words')).filter((c) => c.method === 'POST')
      expect(posts).toHaveLength(5)
    })
    const lemmas = (await callsTo('/api/words'))
      .filter((c) => c.method === 'POST')
      .map((c) => (c.body as { word: { lemma: string } }).word.lemma)
      .sort()
    expect(lemmas).toEqual(['wort1', 'wort11', 'wort2', 'wort6', 'wort8'])
  })

  it('saves retried words even when their forms are padded, and says so', async () => {
    const twelve = Array.from({ length: 12 }, (_, i) => `wort${i + 1}`)
    let calls = 0
    fetchMock.mockImplementation(async (input) => {
      const request = input instanceof Request ? input : new Request(String(input))
      if (request.method === 'POST' && request.url.includes('/api/ai')) {
        calls += 1
        const body = (await bodyOf(request)) as { words?: string[] }
        if (calls <= 2) {
          const first = body.words?.[0] ?? 'wort1'
          return Promise.resolve(json({ words: [{ ...AI_WORD, lemma: first }] }))
        }
        // The retry comes back with padded verb forms — previously unsavable.
        return Promise.resolve(
          json({
            words: (body.words ?? []).map((lemma) => ({
              ...AI_WORD,
              lemma,
              type: 'verb',
              details: {
                mainVerb: lemma,
                praeteritum: ' ',
                partizipPerfekt: ' ',
                auxiliary: 'haben',
                isReflexive: false,
                reflexiveCase: null,
                isSeparable: false,
              },
            })),
          }),
        )
      }
      return Promise.resolve(json({ word: { id: 'w1' } }))
    })
    renderDialog({}, { aiBatchSize: 5 })
    fireEvent.change(screen.getByLabelText('German words or phrases'), {
      target: { value: twelve.join('\n') },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    expect(await screen.findByText('8 words did not come back.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry failed words' }))

    // The retry announces itself…
    await waitFor(async () => {
      expect(await screen.findByRole('status')).toHaveTextContent('Added 8 words.')
    })

    // …and every card, retried ones included, reaches the server on save.
    fireEvent.click(await screen.findByRole('button', { name: 'Save 12 words' }))
    await waitFor(async () => {
      const posts = (await callsTo('/api/words')).filter((c) => c.method === 'POST')
      expect(posts).toHaveLength(12)
    })
    const lemmas = (await callsTo('/api/words'))
      .filter((c) => c.method === 'POST')
      .map((c) => (c.body as { word: { lemma: string } }).word.lemma)
      .sort()
    expect(lemmas).toContain('wort2')
    expect(lemmas).toContain('wort12')
  })

  it('keeps earlier words when generating a second time', async () => {
    renderDialog()
    fireEvent.change(screen.getByLabelText('German words or phrases'), {
      target: { value: 'Bahnhof' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))
    expect(await screen.findByText('Bahnhof')).toBeInTheDocument()

    // A second Generate for more words merges instead of replacing.
    aiResponse = {
      words: [{ ...AI_WORD, lemma: 'Baum', details: { article: 'der', plural: 'Bäume' } }],
    }
    fireEvent.change(screen.getByLabelText('German words or phrases'), {
      target: { value: 'Baum' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))
    expect(await screen.findByText('Baum')).toBeInTheDocument()
    expect(screen.getByText('Bahnhof')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Save 2 words' }))
    await waitFor(async () => {
      const posts = (await callsTo('/api/words')).filter((c) => c.method === 'POST')
      expect(posts).toHaveLength(2)
    })
  })

  it('clears the output at once but keeps the typed list', async () => {
    renderDialog()
    expect(screen.queryByRole('button', { name: 'Clear results' })).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('German words or phrases'), {
      target: { value: 'Bahnhof' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))
    // The Persian meaning only exists in the generated output (the input
    // textarea itself also matches 'Bahnhof', so it cannot prove anything).
    expect(await screen.findByText('ایستگاه')).toBeInTheDocument()

    // A single result needs no confirmation.
    fireEvent.click(screen.getByRole('button', { name: 'Clear results' }))

    await waitFor(() => {
      expect(screen.queryByText('ایستگاه')).not.toBeInTheDocument()
    })
    expect(screen.queryByRole('button', { name: 'Clear results' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Save \d+ word/ })).not.toBeInTheDocument()
    expect(screen.getByLabelText('German words or phrases')).toHaveValue('Bahnhof')
  })

  it('asks first when more than five results are on screen', async () => {
    const six = Array.from({ length: 6 }, (_, i) => `wort${i + 1}`)
    aiResponse = { words: six.map((lemma) => ({ ...AI_WORD, lemma })) }
    renderDialog()
    fireEvent.change(screen.getByLabelText('German words or phrases'), {
      target: { value: six.join('\n') },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))
    expect(await screen.findByText('wort6')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear results' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Clear these 6 words?')

    // Cancelling keeps every result.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('wort6')).toBeInTheDocument()

    // Confirming wipes the output but keeps the typed list.
    fireEvent.click(screen.getByRole('button', { name: 'Clear results' }))
    const confirm = await screen.findByRole('alertdialog')
    fireEvent.click(within(confirm).getByRole('button', { name: 'Clear' }))
    await waitFor(() => {
      expect(screen.queryByText('wort6')).not.toBeInTheDocument()
    })
    expect(screen.getByLabelText('German words or phrases')).toHaveValue(six.join('\n'))
  })

  it('sends the photo sentence with its word and stores it in the note', async () => {
    aiResponse = {
      words: [{ ...AI_WORD, lemma: 'aufgeben', contextMeaning: 'تسلیم شدن', contextNote: null }],
    }
    renderDialog({
      initial: 'gebe',
      initialContexts: { gebe: 'Ich gebe nicht auf' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))
    expect(await screen.findByText('aufgeben')).toBeInTheDocument()

    const ai = await callsTo('/api/ai')
    expect(ai[0]?.body).toMatchObject({
      task: 'generate',
      words: ['gebe'],
      contexts: ['Ich gebe nicht auf'],
    })

    fireEvent.click(screen.getByRole('button', { name: 'Save 1 word' }))
    await waitFor(async () => {
      const posts = (await callsTo('/api/words')).filter((call) => call.method === 'POST')
      expect(posts).toHaveLength(1)
      expect(posts[0]?.body).toMatchObject({
        word: { notes: 'In this sentence: “Ich gebe nicht auf” — تسلیم شدن' },
      })
    })
  })
})
