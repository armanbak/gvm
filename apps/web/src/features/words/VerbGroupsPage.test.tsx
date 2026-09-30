import { render, screen } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { jsonResponse, nounWord, verbWord } from '../../test/words'
import VerbGroupsPage from './VerbGroupsPage'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()
let words: unknown[] = []

function renderPage() {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter>
        <VerbGroupsPage />
      </MemoryRouter>
    </Provider>,
  )
}

beforeEach(() => {
  fetchMock.mockReset()
  words = [verbWord(), nounWord()]
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(String(input))
    if (request.url.includes('/words')) return Promise.resolve(jsonResponse({ words }))
    if (request.url.includes('/me')) {
      return Promise.resolve(
        jsonResponse({ user: { id: 'u1', name: 'Arman', settings: DEFAULT_SETTINGS } }),
      )
    }
    return Promise.resolve(jsonResponse({ users: [] }))
  })
})

describe('VerbGroupsPage', () => {
  it('groups verbs by the preposition they take', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'auf + Akkusativ' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'warten' })).toHaveAttribute('href', '/words/w2')
    expect(screen.getByText('Ich warte auf den Bus.')).toBeInTheDocument()
    expect(screen.getByText('1 verb')).toBeInTheDocument()
  })

  it('ignores verbs that take no fixed preposition', async () => {
    words = [nounWord()]
    renderPage()

    expect(
      await screen.findByText(
        'Verbs that take a fixed preposition will appear here, grouped by that preposition.',
      ),
    ).toBeInTheDocument()
  })
})
