import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { jsonResponse, nounWord } from '../../test/words'
import LearnPage from './LearnPage'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()
let words: unknown[] = [nounWord()]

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

function renderPage() {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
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
}

beforeEach(() => {
  fetchMock.mockReset()
  words = [nounWord()]
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(String(input))
    if (request.url.includes('/words')) return Promise.resolve(jsonResponse({ words }))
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

  it('marks a card as known and moves on', async () => {
    renderPage()
    await screen.findByText('Bahnhof')
    fireEvent.click(screen.getByRole('button', { name: 'Show the answer' }))

    fireEvent.click(await screen.findByRole('button', { name: /I know this/ }))

    await waitFor(async () => {
      const posts = await bodiesFor('/words/actions', 'POST')
      expect(posts[0]).toMatchObject({ action: 'markKnown', wordIds: ['w1'] })
    })
    expect(await screen.findByText('Session complete')).toBeInTheDocument()
  })

  it('keeps the actions disabled until the answer is shown', async () => {
    renderPage()
    await screen.findByText('Bahnhof')
    expect(screen.getByRole('button', { name: /I know this/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Still learning/ })).toBeDisabled()
  })
})
