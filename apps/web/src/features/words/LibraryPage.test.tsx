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
  details: { article: 'der', plural: 'Bahnhöfe' },
  meanings: [
    {
      persian: 'ایستگاه قطار',
      germanExplanation: 'Wo Züge halten',
      persianNote: null,
      preposition: null,
      prepositionCase: null,
      isMain: true,
      similarWords: [],
      examples: [{ german: 'Ich warte am Bahnhof.' }, { german: 'Der Bahnhof ist nah.' }],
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

function numberedWords(count: number): StoredWord[] {
  return Array.from({ length: count }, (_, index) => ({
    ...word,
    id: `w${index}`,
    lemma: `Wort${index}`,
  }))
}

function pagedResponse(url: string): Response {
  const params = new URL(url).searchParams
  const limit = Number(params.get('limit') ?? 10)
  const offset = Number(params.get('cursor') ?? 0)
  const slice = words.slice(offset, offset + limit)
  const end = offset + slice.length
  return jsonResponse({ words: slice, nextCursor: end < words.length ? String(end) : null })
}

function renderPage(path = '/library', settings: Partial<typeof DEFAULT_SETTINGS> = {}) {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
    preloadedState: { settings: { ...DEFAULT_SETTINGS, ...settings } },
  })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <LocationProbe />
        <Routes>
          <Route path="/library/*" element={<LibraryPage />} />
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
    if (url.includes('/words')) return Promise.resolve(pagedResponse(url))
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

  it('hides the duplicate finder when the setting is off', async () => {
    renderPage('/library', { showDuplicates: false })

    await screen.findByText('Bahnhof')
    expect(screen.queryByRole('button', { name: 'Duplicates' })).not.toBeInTheDocument()
  })

  it('shows the duplicate finder by default', async () => {
    renderPage()

    await screen.findByText('Bahnhof')
    expect(screen.getByRole('button', { name: 'Duplicates' })).toBeInTheDocument()
  })

  it('keeps the filters when the scope changes', async () => {
    categories = [{ id: 'c1', name: 'Daily', color: 'teal', sortOrder: 0 }]
    renderPage('/library?type=verb')
    await screen.findByText('Bahnhof')

    fireEvent.click(screen.getByRole('link', { name: 'Daily' }))

    expect(screen.getByTestId('location')).toHaveTextContent('/library/category/c1?type=verb')
    expect(await screen.findByRole('heading', { name: 'Library' })).toBeInTheDocument()
  })

  it('opens a category or section directly from the URL', async () => {
    categories = [{ id: 'c1', name: 'Daily', color: 'teal', sortOrder: 0 }]
    renderPage('/library/category/c1')

    expect(await screen.findByRole('heading', { name: 'Library' })).toBeInTheDocument()
    // Categories load separately from the page shell; wait for the link before
    // asserting its active styling.
    expect(await screen.findByRole('link', { name: 'Daily' })).toHaveClass('bg-accent-soft')
    await waitFor(() => {
      const urls = fetchMock.mock.calls.map((call) => requestUrl(call[0]))
      expect(urls.some((url) => url.includes('/words') && url.includes('categoryId=c1'))).toBe(true)
    })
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

  it('pages ten at a time behind a load more button', async () => {
    words = numberedWords(12)
    renderPage()
    await screen.findByText('Wort0')

    const limits = fetchMock.mock.calls.map((call) =>
      new URL(requestUrl(call[0])).searchParams.get('limit'),
    )
    expect(limits).toContain('10')
    expect(screen.queryByText('Wort10')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    expect(await screen.findByText('Wort11')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument()
    expect(screen.getByText('12 words')).toBeInTheDocument()
  })

  it('selects every word on every page, then clears back to none', async () => {
    words = numberedWords(12)
    renderPage()
    await screen.findByText('Wort0')

    fireEvent.click(screen.getByRole('button', { name: 'Add words or select' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    expect(screen.getByText('0 of 10 selected')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    expect(await screen.findByText('12 of 12 selected')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select Wort11' })).toBeChecked()

    fireEvent.click(screen.getByRole('button', { name: 'None' }))
    expect(screen.getByText('0 of 12 selected')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select Wort0' })).not.toBeChecked()
  })

  it('drops checked words when the search changes the list', async () => {
    words = numberedWords(12)
    renderPage()
    await screen.findByText('Wort0')

    fireEvent.click(screen.getByRole('button', { name: 'Add words or select' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Wort0' }))
    expect(screen.getByText('1 of 10 selected')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('textbox', { name: 'Search words' }), {
      target: { value: 'Wort1' },
    })
    expect(await screen.findByText('0 of 10 selected')).toBeInTheDocument()
  })

  it('opens Add with AI from the floating button', async () => {
    renderPage()
    await screen.findByText('Bahnhof')

    fireEvent.click(screen.getByRole('button', { name: 'Add words or select' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add with AI' }))

    expect(await screen.findByText('Add words with AI')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'New word' })).not.toBeInTheDocument()
  })

  it('keeps the page selection when loading everything fails', async () => {
    words = numberedWords(12)
    fetchMock.mockImplementation((input) => {
      const url = requestUrl(input)
      if (new URL(url).searchParams.get('limit') === '200') {
        return Promise.resolve(jsonResponse({ error: 'nope' }, 500))
      }
      return Promise.resolve(pagedResponse(url))
    })
    renderPage()
    await screen.findByText('Wort0')

    fireEvent.click(screen.getByRole('button', { name: 'Add words or select' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(screen.getByRole('button', { name: 'All' }))

    expect(
      await screen.findByText('Could not load all words. Check your connection and try again.'),
    ).toBeInTheDocument()
    // Back to All (not stuck on Selecting…) with nothing wrongly checked.
    expect(screen.getByRole('button', { name: 'All' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select Wort0' })).not.toBeChecked()
  })
})
