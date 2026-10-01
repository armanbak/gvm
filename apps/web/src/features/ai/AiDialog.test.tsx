import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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
      examples: [
        { de: 'Ich warte am Bahnhof.', fa: 'من صبر می‌کنم.' },
        { de: 'Der Bahnhof ist nah.', fa: 'ایستگاه نزدیک است.' },
      ],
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

function renderDialog(props: Partial<Parameters<typeof AiDialog>[0]> = {}) {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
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
})
