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

const CANDIDATES = [
  {
    lemma: 'reisen',
    type: 'verb',
    cefrLevel: 'A1',
    details: {
      mainVerb: 'reisen',
      praeteritum: 'reiste',
      partizipPerfekt: 'gereist',
      auxiliary: 'sein',
      isSeparable: false,
    },
    meanings: [
      {
        isMain: true,
        persian: 'سفر کردن',
        germanExplanation: 'Sich an einen anderen Ort bewegen.',
        examples: [
          { de: 'Wir reisen nach Berlin.' },
          { de: 'Sie ist viel gereist.' },
        ],
      },
    ],
  },
  {
    lemma: 'Reise',
    type: 'noun',
    cefrLevel: 'A1',
    details: { article: 'die', plural: 'Reisen' },
    meanings: [
      {
        isMain: true,
        persian: 'سفر',
        germanExplanation: 'Der Weg an einen anderen Ort.',
        examples: [
          { de: 'Die Reise war schön.' },
          { de: 'Gute Reise!' },
        ],
      },
    ],
  },
]

let aiResponse: unknown = { words: CANDIDATES }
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

function openFadeTab() {
  renderPage()
  const tab = screen.getByRole('tab', { name: 'Fa → De' })
  fireEvent.pointerDown(tab)
  fireEvent.mouseDown(tab)
  fireEvent.click(tab)
}

beforeEach(() => {
  fetchMock.mockReset()
  postedBodies.length = 0
  localStorage.clear()
  aiResponse = { words: CANDIDATES }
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

describe('FaDeTab', () => {
  it('translates a Persian word into ranked candidates', async () => {
    openFadeTab()
    fireEvent.change(screen.getByLabelText('Persian word'), { target: { value: 'سفر' } })
    fireEvent.click(screen.getByRole('button', { name: 'Translate' }))
    expect(await screen.findByText('2 candidates for “سفر” — pick one, then save it.')).toBeInTheDocument()
    expect(screen.getByText('reisen')).toBeInTheDocument()
    expect(screen.getByText('Reise')).toBeInTheDocument()
    await waitFor(() => expect(postedBodies).toHaveLength(1))
    expect(postedBodies[0]).toMatchObject({ task: 'translate_from_persian', persian: 'سفر' })
  })

  it('saves only the selected candidate', async () => {
    openFadeTab()
    fireEvent.change(screen.getByLabelText('Persian word'), { target: { value: 'سفر' } })
    fireEvent.click(screen.getByRole('button', { name: 'Translate' }))
    await screen.findByText('reisen')

    // The second candidate is a radio: select it, then save it by name.
    const radios = await screen.findAllByRole('radio')
    expect(radios).toHaveLength(2)
    fireEvent.click(radios[1]!)
    fireEvent.click(screen.getByRole('button', { name: 'Save Reise to library' }))

    expect(await screen.findByText('Saved Reise to your library.')).toBeInTheDocument()
    expect(await screen.findByLabelText('Recent transforms')).toBeInTheDocument()
    // One "Fa → De" is the tab itself, the other is the history chip.
    expect(screen.getAllByText('Fa → De')).toHaveLength(2)
  })

  it('shows an empty state when Gemini finds nothing', async () => {
    aiResponse = { words: [] }
    openFadeTab()
    fireEvent.change(screen.getByLabelText('Persian word'), { target: { value: 'xyz' } })
    fireEvent.click(screen.getByRole('button', { name: 'Translate' }))

    expect(await screen.findByText('No common translation found')).toBeInTheDocument()
  })

  it('shows the server message when the model fails', async () => {
    aiStatus = 502
    aiResponse = { error: 'The AI answer was malformed', code: 'malformed' }
    openFadeTab()
    fireEvent.change(screen.getByLabelText('Persian word'), { target: { value: 'سفر' } })
    fireEvent.click(screen.getByRole('button', { name: 'Translate' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The AI answer was malformed')
  })
})
