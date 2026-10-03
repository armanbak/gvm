import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { scopeReducer } from '../scope/scopeSlice'
import { setScope } from '../scope/scopeSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { jsonResponse, nounWord, verbWord } from '../../test/words'
import LearnPage from './LearnPage'

vi.mock('@wortschatz/shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@wortschatz/shared')>()
  return { ...actual, shuffle: <T,>(words: T[]): T[] => [...words] }
})

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()
let words: unknown[] = [nounWord()]

const categories = [{ id: 'c1', name: 'Reise', color: 'sand', sortOrder: 0 }]
const sections = [{ id: 's1', categoryId: 'c1', name: 'Unterwegs', sortOrder: 0 }]

async function bodiesFor(path: string, method: string): Promise<unknown[]> {
  const out: unknown[] = []
  for (const [input, init] of fetchMock.mock.calls) {
    const request = input instanceof Request ? input : new Request(String(input))
    if ((init?.method ?? request.method) !== method || !request.url.includes(path)) continue
    const text = await request.text()
    out.push(text ? (JSON.parse(text) as unknown) : null)
  }
  return out
}

function wordUrls(): string[] {
  return fetchMock.mock.calls
    .map(([input]) => (input instanceof Request ? input.url : String(input)))
    .filter((url) => url.includes('/words') && !url.includes('/words/actions'))
}

function renderPage() {
  const store = configureStore({
    reducer: {
      settings: settingsReducer,
      scope: scopeReducer,
      [apiSlice.reducerPath]: apiSlice.reducer,
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter>
        <LearnPage />
      </MemoryRouter>
    </Provider>,
  )
  return store
}

beforeEach(() => {
  fetchMock.mockReset()
  localStorage.clear()
  words = [nounWord()]
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(String(input))
    if (request.url.includes('/words/actions'))
      return Promise.resolve(jsonResponse({ affected: 1, deleted: 0, unlinked: 0 }))
    if (request.url.includes('/words')) {
      // Answer like the server: honour the filter params the page sends.
      const params = new URL(request.url).searchParams
      let filtered = [...words] as ReturnType<typeof nounWord>[]
      const type = params.get('type')
      const known = params.get('known')
      if (type) filtered = filtered.filter((word) => word.type === type)
      if (known) filtered = filtered.filter((word) => word.knownStatus === known)
      if (params.get('important') === '1') filtered = filtered.filter((word) => word.isImportant)
      return Promise.resolve(jsonResponse({ words: filtered }))
    }
    if (request.url.includes('/categories')) return Promise.resolve(jsonResponse({ categories }))
    if (request.url.includes('/sections')) return Promise.resolve(jsonResponse({ sections }))
    if (request.url.includes('/me')) {
      return Promise.resolve(
        jsonResponse({ user: { id: 'u1', name: 'Arman', settings: DEFAULT_SETTINGS } }),
      )
    }
    if (request.url.includes('/users')) return Promise.resolve(jsonResponse({ users: [] }))
    return Promise.resolve(jsonResponse({ affected: 1, deleted: 0, unlinked: 0 }))
  })
})

describe('LearnPage', () => {
  it('shows the empty state when the library is empty', async () => {
    words = []
    renderPage()
    expect(await screen.findByText('Nothing to review yet')).toBeInTheDocument()
  })

  it('reveals the Persian meaning only after the card is flipped', async () => {
    renderPage()

    expect(await screen.findByText('Bahnhof')).toBeInTheDocument()
    expect(screen.queryByText('ایستگاه قطار')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show the answer' }))

    expect(await screen.findByText('ایستگاه قطار')).toBeInTheDocument()
    expect(screen.getByText('Der Ort, an dem Züge halten.')).toBeInTheDocument()
  })

  it('hides the answer by tapping anywhere on it', async () => {
    renderPage()
    await screen.findByText('Bahnhof')
    fireEvent.click(screen.getByRole('button', { name: 'Show the answer' }))
    expect(await screen.findByText('ایستگاه قطار')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Der Ort, an dem Züge halten.'))
    await waitFor(() => expect(screen.queryByText('ایستگاه قطار')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Show the answer' })).toBeInTheDocument()
  })

  it('grades from the front: saves, reveals and stays on the card', async () => {
    renderPage()
    await screen.findByText('Bahnhof')

    // No forced reveal first: the grade buttons are enabled right away,
    // and there is no Hide button — tapping the answer hides it.
    expect(screen.queryByRole('button', { name: 'Hide answer' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /I know this/ }))

    await waitFor(async () => {
      const posts = await bodiesFor('/words/actions', 'POST')
      expect(posts[0]).toMatchObject({ action: 'markKnown', wordIds: ['w1'] })
    })
    // The answer is revealed and the session stays on this card.
    expect(await screen.findByText('ایستگاه قطار')).toBeInTheDocument()
    expect(screen.queryByText('Session complete')).not.toBeInTheDocument()

    // After grading only Skip and Previous remain: the grade buttons lock.
    expect(screen.getByRole('button', { name: /I know this/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Still learning/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Skip' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(await screen.findByText('Session complete')).toBeInTheDocument()
  })

  it('keeps its place when grading triggers a refetch', async () => {
    words = [nounWord(), nounWord({ lemma: 'Tasche' }, 'w2')]
    renderPage()
    await screen.findByText('Bahnhof')
    expect(screen.getByText('1 / 2')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Still learning/ }))

    await waitFor(async () => {
      const posts = await bodiesFor('/words/actions', 'POST')
      expect(posts[0]).toMatchObject({ action: 'markUnknown' })
    })
    // The refetch must not reshuffle or restart: still card one, revealed.
    await waitFor(() => expect(wordUrls().length).toBeGreaterThan(1))
    expect(screen.getByText('1 / 2')).toBeInTheDocument()
    expect(await screen.findByText('ایستگاه قطار')).toBeInTheDocument()

    // Moving on unlocks grading for the next card.
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(await screen.findByText('2 / 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /I know this/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /Still learning/ })).toBeEnabled()
  })

  it('practises the globally selected category', async () => {
    const store = renderPage()
    await screen.findByText('Bahnhof')

    store.dispatch(setScope({ scope: 'category', id: 'c1' }))

    await waitFor(() =>
      expect(wordUrls().some((url) => url.includes('categoryId=c1'))).toBe(true),
    )
    expect(await screen.findByText(/Practising Reise/)).toBeInTheDocument()
  })

  it('falls back to all words when the stored place is gone', async () => {
    const store = renderPage()
    await screen.findByText('Bahnhof')

    store.dispatch(setScope({ scope: 'section', id: 'gone' }))
    expect(await screen.findByText(/Practising All words/)).toBeInTheDocument()
    expect(await screen.findByText('Bahnhof')).toBeInTheDocument()
  })

  it('filters the deck by word type', async () => {
    words = [nounWord(), verbWord({ knownStatus: 'known' }, 'w2')]
    renderPage()
    await screen.findByText('Bahnhof')

    fireEvent.click(screen.getByRole('button', { name: /Filters/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Verb' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show words' }))

    await waitFor(() =>
      expect(wordUrls().some((url) => url.includes('type=verb'))).toBe(true),
    )
    expect(await screen.findByText('warten')).toBeInTheDocument()
    expect(screen.getByText('1 / 1')).toBeInTheDocument()
  })

  it('filters the deck by still-learning status', async () => {
    words = [nounWord(), verbWord({ knownStatus: 'known' }, 'w2')]
    renderPage()
    await screen.findByText('Bahnhof')

    fireEvent.click(screen.getByRole('button', { name: /Filters/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Still learning' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show words' }))

    await waitFor(() =>
      expect(wordUrls().some((url) => url.includes('known=unknown'))).toBe(true),
    )
    expect(await screen.findByText('Bahnhof')).toBeInTheDocument()
    expect(screen.getByText('1 / 1')).toBeInTheDocument()
  })

  it('filters starred words and clears back to everything', async () => {
    words = [nounWord(), verbWord({ isImportant: true }, 'w2')]
    renderPage()
    await screen.findByText('Bahnhof')

    fireEvent.click(screen.getByRole('button', { name: /Filters/ }))
    fireEvent.click(await screen.findByRole('switch', { name: 'Starred words only' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show words' }))

    await waitFor(() =>
      expect(wordUrls().some((url) => url.includes('important=1'))).toBe(true),
    )
    expect(await screen.findByText('warten')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Filters/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Clear all' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show words' }))

    await waitFor(() => expect(screen.getByText('1 / 2')).toBeInTheDocument())
    expect(await screen.findByText('Bahnhof')).toBeInTheDocument()
  })

  it('offers to clear the filters when nothing matches', async () => {
    words = []
    renderPage()
    expect(await screen.findByText('Nothing to review yet')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Filters/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Verb' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show words' }))

    expect(await screen.findByText('No words match these filters')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(await screen.findByText('Nothing to review yet')).toBeInTheDocument()
  })
})
