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

const NOUN_ANSWER = {
  lemma: 'Lauf',
  type: 'noun',
  cefrLevel: 'B1',
  details: { article: 'der', plural: 'Läufe' },
  meanings: [
    {
      isMain: true,
      persian: 'دویدن',
      germanExplanation: 'Schnelle Fortbewegung zu Fuß.',
      examples: [
        { de: 'Der Lauf war anstrengend.' },
        { de: 'Er gewinnt den Lauf.' },
      ],
    },
  ],
}

const VERB_ANSWER = {
  lemma: 'antworten',
  type: 'verb',
  cefrLevel: 'A2',
  details: {
    mainVerb: 'antworten',
    praeteritum: 'antwortete',
    partizipPerfekt: 'geantwortet',
    auxiliary: 'haben',
    isSeparable: false,
  },
  meanings: [
    {
      isMain: true,
      persian: 'جواب دادن',
      germanExplanation: 'Auf eine Frage reagieren.',
      examples: [
        { de: 'Sie antwortet schnell.' },
        { de: 'Er hat geantwortet.' },
      ],
    },
  ],
}

let aiResponse: unknown = { words: [NOUN_ANSWER] }
let aiStatus = 200
const postedBodies: unknown[] = []

function renderPage(initialEntry = '/lab') {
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
      <MemoryRouter initialEntries={[initialEntry]}>
        <LabPage />
      </MemoryRouter>
    </Provider>,
  )
}

beforeEach(() => {
  fetchMock.mockReset()
  postedBodies.length = 0
  localStorage.clear()
  aiResponse = { words: [NOUN_ANSWER] }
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
    if (request.url.includes('/api/grammar')) {
      return Promise.resolve(json({ entries: [] }))
    }
    return Promise.resolve(json({}))
  })
})

describe('LabPage', () => {
  it('derives a noun from a verb in auto mode', async () => {
    renderPage()
    fireEvent.change(screen.getByLabelText('German word'), { target: { value: 'laufen' } })
    fireEvent.click(screen.getByRole('button', { name: 'Transform' }))

    expect(await screen.findByText('Lauf')).toBeInTheDocument()
    expect(screen.getByText('Verb → Noun')).toBeInTheDocument()
    await waitFor(() => expect(postedBodies).toHaveLength(1))
    expect(postedBodies[0]).toMatchObject({ task: 'derive_noun_from_verb', lemma: 'laufen' })
  })

  it('derives a verb from a noun in auto mode', async () => {
    aiResponse = { words: [VERB_ANSWER] }
    renderPage()
    fireEvent.change(screen.getByLabelText('German word'), { target: { value: 'Antwort' } })
    fireEvent.click(screen.getByRole('button', { name: 'Transform' }))

    expect(await screen.findByText('antworten')).toBeInTheDocument()
    await waitFor(() => expect(postedBodies).toHaveLength(1))
    expect(postedBodies[0]).toMatchObject({ task: 'derive_verb_from_noun', lemma: 'Antwort' })
  })

  it('saves the derived word and records history', async () => {
    renderPage()
    fireEvent.change(screen.getByLabelText('German word'), { target: { value: 'laufen' } })
    fireEvent.click(screen.getByRole('button', { name: 'Transform' }))
    fireEvent.click(await screen.findByRole('button', { name: /Save 1 word to library/ }))

    expect(await screen.findByText('Saved to your library')).toBeInTheDocument()
    expect(await screen.findByLabelText('Recent transforms')).toBeInTheDocument()
  })

  it('shows an empty state when Gemini finds nothing', async () => {
    aiResponse = { words: [] }
    renderPage()
    fireEvent.change(screen.getByLabelText('German word'), { target: { value: 'xyz' } })
    fireEvent.click(screen.getByRole('button', { name: 'Transform' }))

    expect(await screen.findByText('No common derivation found')).toBeInTheDocument()
  })

  it('shows the server message when the model fails', async () => {
    aiStatus = 502
    aiResponse = { error: 'The AI answer was malformed', code: 'malformed' }
    renderPage()
    fireEvent.change(screen.getByLabelText('German word'), { target: { value: 'laufen' } })
    fireEvent.click(screen.getByRole('button', { name: 'Transform' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The AI answer was malformed')
  })

  it('marks derived entries as selectable for the toolbar', async () => {
    renderPage()
    fireEvent.change(screen.getByLabelText('German word'), { target: { value: 'laufen' } })
    fireEvent.click(screen.getByRole('button', { name: 'Transform' }))

    expect(await screen.findByText('Lauf')).toBeInTheDocument()
    expect(document.querySelector('[data-selectable]')).not.toBeNull()
  })
})

function seedHistory(): void {
  localStorage.setItem(
    'wortschatz.lab-history.v1',
    JSON.stringify([
      {
        id: 'h1',
        kind: 'morph',
        source: 'laufen',
        direction: 'verb-to-noun',
        resultLemma: 'Lauf',
        resultType: 'noun',
        at: new Date().toISOString(),
      },
    ]),
  )
}

function switchTab(name: string): void {
  const tab = screen.getByRole('tab', { name })
  fireEvent.pointerDown(tab)
  fireEvent.mouseDown(tab)
  fireEvent.click(tab)
}

describe('LabPage tabs', () => {
  it('starts on morph and switches to grammar and saved tabs', async () => {
    renderPage()

    expect(await screen.findByRole('tab', { name: 'Verb ⇄ Noun' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByLabelText('German word')).toBeInTheDocument()

    switchTab('Grammatik')
    expect(
      await screen.findByPlaceholderText('Passiv im Präsens, Konjunktiv II …'),
    ).toBeInTheDocument()

    switchTab('Gespeichert')
    expect(await screen.findByText('Noch nichts gespeichert')).toBeInTheDocument()
  })

  it('opens the grammar tab from the URL', async () => {
    renderPage('/lab?tab=grammar')

    expect(await screen.findByRole('tab', { name: 'Grammatik' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(
      await screen.findByPlaceholderText('Passiv im Präsens, Konjunktiv II …'),
    ).toBeInTheDocument()
  })

  it('opens the adjective tab from the URL', async () => {
    renderPage('/lab?tab=adjective')

    expect(await screen.findByRole('tab', { name: '⇄ Adjective' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(
      await screen.findByPlaceholderText('lesen, Wolke, schön …'),
    ).toBeInTheDocument()
  })

  it('replays an adjective history entry on the adjective tab', async () => {
    localStorage.setItem(
      'wortschatz.lab-history.v1',
      JSON.stringify([
        {
          id: 'h2',
          kind: 'adjective',
          source: 'lesen',
          direction: 'to-adjective',
          resultLemma: 'lesbar',
          resultType: 'adjective',
          at: new Date().toISOString(),
        },
      ]),
    )
    renderPage()
    expect(await screen.findByLabelText('Recent transforms')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /lesen.*lesbar/s }))
    expect(await screen.findByRole('tab', { name: '⇄ Adjective' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(await screen.findByDisplayValue('lesen')).toBeInTheDocument()
    expect(screen.getByLabelText('Recent transforms')).toBeInTheDocument()
  })

  it('shows recent transforms on morph but hides them on grammar tabs', async () => {
    seedHistory()
    renderPage()
    expect(await screen.findByLabelText('Recent transforms')).toBeInTheDocument()

    switchTab('Grammatik')
    await screen.findByPlaceholderText('Passiv im Präsens, Konjunktiv II …')
    expect(screen.queryByLabelText('Recent transforms')).not.toBeInTheDocument()

    switchTab('Gespeichert')
    await screen.findByText('Noch nichts gespeichert')
    expect(screen.queryByLabelText('Recent transforms')).not.toBeInTheDocument()
  })
})
