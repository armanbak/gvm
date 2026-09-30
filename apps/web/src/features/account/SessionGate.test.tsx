import { render, screen } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings, type User } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { SessionGate } from './SessionGate'

type FetchArgs = Parameters<typeof fetch>

function requestUrl(input: FetchArgs[0]): string {
  return input instanceof Request ? input.url : String(input)
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function user(overrides: Partial<User> = {}): User {
  return { id: 'user-1', name: 'Arman', settings: { ...DEFAULT_SETTINGS }, ...overrides }
}

function makeStore() {
  return configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
}

function renderGate(store: ReturnType<typeof makeStore>) {
  return render(
    <Provider store={store}>
      <SessionGate>
        <div data-testid="app">ready</div>
      </SessionGate>
    </Provider>,
  )
}

const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

beforeEach(() => {
  localStorage.clear()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

describe('SessionGate', () => {
  it('shows the profile picker when nobody is signed in', async () => {
    fetchMock.mockImplementation((input) =>
      Promise.resolve(
        requestUrl(input).includes('/users')
          ? jsonResponse({ users: [] })
          : jsonResponse({ error: 'Sign in to continue.' }, 401),
      ),
    )

    renderGate(makeStore())

    expect(await screen.findByText('Who is learning German today?')).toBeInTheDocument()
    expect(screen.queryByTestId('app')).not.toBeInTheDocument()
  })

  it('renders the app once a session resolves', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ user: user() }))

    renderGate(makeStore())

    expect(await screen.findByTestId('app')).toBeInTheDocument()
  })

  it('offers a retry when the session check fails for a real reason', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'Something went wrong.' }, 500))

    renderGate(makeStore())

    expect(await screen.findByText('Could not verify your session')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Try again/i })).toBeInTheDocument()
    expect(screen.queryByTestId('app')).not.toBeInTheDocument()
  })

  it('adopts the signed-in account settings', async () => {
    const settings: Settings = { ...DEFAULT_SETTINGS, theme: 'dark', showPersian: false }
    fetchMock.mockResolvedValue(jsonResponse({ user: user({ settings }) }))

    const store = makeStore()
    renderGate(store)

    await screen.findByTestId('app')
    expect(store.getState().settings).toEqual(settings)
  })
})
