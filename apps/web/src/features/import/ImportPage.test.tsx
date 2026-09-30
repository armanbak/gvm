import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { jsonResponse, nounWord } from '../../test/words'
import ImportPage from './ImportPage'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

const AI_ANSWER = {
  words: [
    {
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
    },
  ],
}

const BACKUP = {
  version: 'wortschatz-export/v1',
  exportedAt: '2026-01-01T00:00:00.000Z',
  categories: [{ id: 'c1', name: 'Travel', color: 'teal', sortOrder: 0 }],
  sections: [{ id: 's1', categoryId: 'c1', name: 'Station', sortOrder: 0 }],
  words: [{ ...nounWord(), id: 'w1', sectionIds: ['s1'] }],
}

const bodyCache = new Map<Request, unknown>()

async function bodyOf(request: Request): Promise<unknown> {
  if (bodyCache.has(request)) return bodyCache.get(request)
  const text = await request.text()
  const parsed = text ? (JSON.parse(text) as unknown) : null
  bodyCache.set(request, parsed)
  return parsed
}

async function postsTo(path: string): Promise<unknown[]> {
  const out: unknown[] = []
  for (const [input, init] of fetchMock.mock.calls) {
    const request = input instanceof Request ? input : new Request(String(input), init)
    if ((init?.method ?? request.method) !== 'POST' || !request.url.includes(path)) continue
    out.push(await bodyOf(request))
  }
  return out
}

/**
 * Radix activates a tab on pointer/mouse-down, not on click, so all three have
 * to be sent for a programmatic activation to look like a real press.
 */
function activateTab(name: string): void {
  const trigger = screen.getByRole('tab', { name })
  fireEvent.pointerDown(trigger)
  fireEvent.mouseDown(trigger)
  fireEvent.click(trigger)
}

function renderPage() {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter>
        <ImportPage />
      </MemoryRouter>
    </Provider>,
  )
}

beforeEach(() => {
  fetchMock.mockReset()
  bodyCache.clear()
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(String(input))
    if (request.url.includes('/api/ai')) return Promise.resolve(jsonResponse(AI_ANSWER))
    if (request.method === 'POST' && request.url.includes('/api/backup')) {
      return Promise.resolve(jsonResponse({ categories: 1, sections: 1, words: 1, skipped: 0 }))
    }
    return Promise.resolve(jsonResponse({ words: [], categories: [], sections: [] }))
  })
})

describe('ImportPage', () => {
  it('offers both exports and the three ways in', () => {
    renderPage()

    expect(screen.getByRole('link', { name: /Backup file \(JSON\)/ })).toHaveAttribute(
      'href',
      '/api/backup',
    )
    expect(screen.getByRole('link', { name: /Words \(CSV\)/ })).toHaveAttribute(
      'href',
      '/api/backup/csv',
    )
    expect(screen.getByRole('tab', { name: 'AI answer' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Word list' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Backup file' })).toBeInTheDocument()
  })

  it('refuses a pasted answer that fails validation', async () => {
    renderPage()

    fireEvent.change(screen.getByLabelText('Paste the AI answer'), {
      target: { value: '{not json' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Check it' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('json')
    expect(await postsTo('/api/words')).toHaveLength(0)
  })

  it('imports a valid pasted answer', async () => {
    renderPage()

    fireEvent.change(screen.getByLabelText('Paste the AI answer'), {
      target: { value: JSON.stringify(AI_ANSWER) },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Check it' }))

    expect(await screen.findByText('1 entry ready to import')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 word' }))

    await waitFor(async () => expect(await postsTo('/api/words')).toHaveLength(1))
    expect(await screen.findByRole('status')).toHaveTextContent('1 word added to your library.')
  })

  it('sends a word list to the model', async () => {
    renderPage()
    activateTab('Word list')

    fireEvent.change(screen.getByLabelText('German words'), { target: { value: 'Haus\nBaum' } })
    expect(screen.getByText('2 words to look up')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Fill them in with AI' }))
    await waitFor(async () => {
      const ai = await postsTo('/api/ai')
      expect(ai[0]).toMatchObject({ task: 'generate', words: ['Haus', 'Baum'] })
    })
  })

  it('restores a pasted backup in replace mode', async () => {
    renderPage()
    activateTab('Backup file')

    fireEvent.change(screen.getByLabelText('Paste the backup'), {
      target: { value: JSON.stringify(BACKUP) },
    })

    expect(await screen.findByText(/1 word · 1 category · 1 section/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radiogroup', { name: /How to apply/ }))
    fireEvent.click(screen.getByRole('radio', { name: 'Replace' }))
    fireEvent.click(screen.getByRole('button', { name: 'Replace my library' }))

    await waitFor(async () => {
      const requests = await postsTo('/api/backup')
      expect(requests[0]).toMatchObject({ mode: 'replace' })
    })
    expect(await screen.findByRole('status')).toHaveTextContent('Restored 1 word')
  })
})
