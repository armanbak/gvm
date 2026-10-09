import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import LabPage from './LabPage'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const ADJECTIVE_ANSWER = {
  lemma: 'lesbar',
  type: 'adjective',
  cefrLevel: 'B1',
  details: { comparative: 'lesbarer', superlative: 'am lesbarsten', opposite: null },
  meanings: [
    {
      isMain: true,
      persian: 'خوانا',
      germanExplanation: 'So geschrieben, dass man es lesen kann.',
      examples: [
        { de: 'Die Schrift ist gut lesbar.' },
        { de: 'Der Text war kaum lesbar.' },
      ],
    },
  ],
}

let aiResponse: unknown = { words: [ADJECTIVE_ANSWER] }
let aiStatus = 200
const postedBodies: unknown[] = []

function renderPage() {
  const store = configureStore({
    reducer: {
      settings: settingsReducer,
      [apiSlice.reducerPath]: apiSlice.reducer,
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter>
        <LabPage />
      </MemoryRouter>
    </Provider>,
  )
}

function openAdjTab() {
  renderPage()
  const tab = screen.getByRole('tab', { name: '⇄ Adjective' })
  fireEvent.pointerDown(tab)
  fireEvent.mouseDown(tab)
  fireEvent.click(tab)
}

beforeEach(() => {
  fetchMock.mockReset()
  postedBodies.length = 0
  localStorage.clear()
  aiResponse = { words: [ADJECTIVE_ANSWER] }
  aiStatus = 200
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((input, init) => {
    const request = input instanceof Request ? input : new Request(String(input), init)
    const method = init?.method ?? request.method
    if (request.url.includes('/api/ai') && method === 'POST') {
      return request
        .text()
        .then((text) => {
          postedBodies.push(text ? JSON.parse(text) : null)
        })
        .then(() => json(aiResponse, aiStatus))
    }
    if (request.url.includes('/api/words') && method === 'POST') {
      return Promise.resolve(json({ word: { id: 'w1' } }))
    }
    if (request.url.includes('/me')) {
      return Promise.resolve(
        json({ user: { id: 'u1', name: 'Arman', settings: DEFAULT_SETTINGS } }),
      )
    }
    return Promise.resolve(json({}))
  })
})

describe('AdjTab', () => {
  it('derives an adjective from a verb in auto mode', async () => {
    openAdjTab()
    fireEvent.change(screen.getByLabelText('German word'), { target: { value: 'lesen' } })
    fireEvent.click(screen.getByRole('button', { name: 'Derive' }))

    expect(await screen.findByText('lesbar')).toBeInTheDocument()
    expect(screen.getByText('→ Adjective · auto-detected')).toBeInTheDocument()
    await waitFor(() => expect(postedBodies).toHaveLength(1))
    expect(postedBodies[0]).toMatchObject({ task: 'derive_adjective', lemma: 'lesen' })
  })

  it('saves the derived words and records adjective history', async () => {
    openAdjTab()
    fireEvent.change(screen.getByLabelText('German word'), { target: { value: 'lesen' } })
    fireEvent.click(screen.getByRole('button', { name: 'Derive' }))
    fireEvent.click(await screen.findByRole('button', { name: /Save 1 word to library/ }))

    expect(await screen.findByText('Saved to your library')).toBeInTheDocument()
    expect(await screen.findByLabelText('Recent transforms')).toBeInTheDocument()
    // One "→ Adjective" is the direction toggle, the other is the history chip.
    expect(screen.getAllByText('→ Adjective')).toHaveLength(2)
  })

  it('shows an empty state when Gemini finds nothing', async () => {
    aiResponse = { words: [] }
    openAdjTab()
    fireEvent.change(screen.getByLabelText('German word'), { target: { value: 'xyz' } })
    fireEvent.click(screen.getByRole('button', { name: 'Derive' }))

    expect(await screen.findByText('No common derivation found')).toBeInTheDocument()
  })

  it('shows the server message when the model fails', async () => {
    aiStatus = 502
    aiResponse = { error: 'The AI answer was malformed', code: 'malformed' }
    openAdjTab()
    fireEvent.change(screen.getByLabelText('German word'), { target: { value: 'lesen' } })
    fireEvent.click(screen.getByRole('button', { name: 'Derive' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The AI answer was malformed')
  })
})
