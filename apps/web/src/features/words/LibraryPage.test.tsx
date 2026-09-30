import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Category, type StoredWord } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import LibraryPage from './LibraryPage'

const word: StoredWord = {
  id: 'w1',
  type: 'noun',
  lemma: 'Bahnhof',
  cefrLevel: 'A1',
  isImportant: false,
  knownStatus: 'unknown',
  notes: null,
  details: { article: 'der', plural: 'Bahnhöfe', genitive: 'des Bahnhofs' },
  meanings: [
    {
      persian: 'ایستگاه قطار',
      germanExplanation: 'Wo Züge halten',
      persianNote: null,
      preposition: null,
      prepositionCase: null,
      isMain: true,
      examples: [
        { german: 'Ich warte am Bahnhof.', persian: 'من در ایستگاه صبر می‌کنم.' },
        { german: 'Der Bahnhof ist nah.', persian: 'ایستگاه نزدیک است.' },
      ],
    },
  ],
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  sectionIds: [],
}

function LocationProbe() {
  const location = useLocation()
  return <span data-testid="location">{`${location.pathname}${location.search}`}</span>
}

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()
let words: StoredWord[] = [word]
let categories: Category[] = []

function requestUrl(input: FetchArgs[0]): string {
  return input instanceof Request ? input.url : String(input)
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderPage(path = '/library') {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <LocationProbe />
        <Routes>
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/library/:scopeType/:scopeId" element={<LibraryPage />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  )
}

beforeEach(() => {
  words = [word]
  categories = []
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((input) => {
    const url = requestUrl(input)
    if (url.includes('/categories')) return Promise.resolve(jsonResponse({ categories }))
    if (url.includes('/sections')) return Promise.resolve(jsonResponse({ sections: [] }))
    if (url.includes('/words')) return Promise.resolve(jsonResponse({ words, nextCursor: null }))
    return Promise.resolve(jsonResponse({ error: 'Not found' }, 404))
  })
})

describe('LibraryPage', () => {
  it('lists the words with their Persian meaning', async () => {
    renderPage()

    expect(await screen.findByText('Bahnhof')).toBeInTheDocument()
    expect(screen.getByText('ایستگاه قطار')).toBeInTheDocument()
    expect(screen.getByText('der')).toBeInTheDocument()
    expect(DEFAULT_SETTINGS.showPersian).toBe(true)
  })

  it('explains an empty library instead of showing a blank list', async () => {
    words = []
    renderPage()

    expect(await screen.findByText('Nothing here yet')).toBeInTheDocument()
  })

  it('keeps the filters when the scope changes', async () => {
    categories = [{ id: 'c1', name: 'Daily', color: 'teal', sortOrder: 0 }]
    renderPage('/library?type=verb')
    await screen.findByText('Bahnhof')

    fireEvent.click(screen.getByRole('link', { name: 'Daily' }))

    expect(screen.getByTestId('location')).toHaveTextContent('/library/category/c1?type=verb')
  })

  it('sends the chosen filters to the api', async () => {
    renderPage()
    await screen.findByText('Bahnhof')

    fireEvent.click(screen.getByRole('button', { name: /Filters/i }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Verb' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Show words' }))

    await waitFor(() => {
      const urls = fetchMock.mock.calls.map((call) => requestUrl(call[0]))
      expect(urls.some((url) => url.includes('/words') && url.includes('type=verb'))).toBe(true)
    })
  })
})
