import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { nounWord } from '../../test/words'
import CategoriesPage from './CategoriesPage'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const CATEGORY = { id: 'c1', name: 'Travel', color: 'teal', sortOrder: 0 }
const SECTION = { id: 's1', categoryId: 'c1', name: 'At the station', sortOrder: 0 }

/** Bodies can only be read once, so each Request's payload is memoised. */
const bodyCache = new Map<Request, unknown>()

async function bodyOf(request: Request): Promise<unknown> {
  if (bodyCache.has(request)) return bodyCache.get(request)
  const text = await request.text()
  const parsed = text ? (JSON.parse(text) as unknown) : null
  bodyCache.set(request, parsed)
  return parsed
}

async function posts(path: string): Promise<{ url: string; body: unknown }[]> {
  const found: { url: string; body: unknown }[] = []
  for (const [input, init] of fetchMock.mock.calls) {
    const request = input instanceof Request ? input : new Request(String(input), init)
    if ((init?.method ?? request.method) !== 'POST' || !request.url.includes(path)) continue
    found.push({ url: new URL(request.url).pathname, body: await bodyOf(request) })
  }
  return found
}

function renderPage() {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/categories']}>
        <CategoriesPage />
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
    if (request.url.includes('/categories'))
      return Promise.resolve(json({ categories: [CATEGORY] }))
    if (request.url.includes('/sections')) return Promise.resolve(json({ sections: [SECTION] }))
    if (request.url.includes('/words')) return Promise.resolve(json({ words: [], nextCursor: null }))
    if (request.url.includes('/users')) return Promise.resolve(json({ users: [] }))
    if (request.url.includes('/me')) {
      return Promise.resolve(
        json({ user: { id: 'u1', name: 'Arman', settings: DEFAULT_SETTINGS } }),
      )
    }
    return Promise.resolve(json({}))
  })
})

describe('CategoriesPage', () => {
  it('lists categories with their sections', async () => {
    renderPage()

    expect(await screen.findByLabelText('Category name')).toHaveValue('Travel')
    expect(screen.getByLabelText('Rename At the station')).toBeInTheDocument()
  })

  it('creates a category with the chosen name and colour', async () => {
    renderPage()
    await screen.findByLabelText('Category name')

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Grammar' } })
    fireEvent.click(screen.getByRole('radio', { name: 'plum' }))
    fireEvent.click(screen.getByRole('button', { name: /Add category/ }))

    await waitFor(async () => expect(await posts('/categories')).toHaveLength(1))
    const body = (await posts('/categories'))[0]!.body
    expect(body).toMatchObject({ name: 'Grammar', color: 'plum' })
  })

  it('adds a section under the category', async () => {
    renderPage()
    await screen.findByLabelText('Category name')

    fireEvent.change(screen.getByLabelText('New section'), { target: { value: 'Tickets' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    await waitFor(async () => expect(await posts('/sections')).toHaveLength(1))
    const body = (await posts('/sections'))[0]!.body
    expect(body).toMatchObject({ categoryId: 'c1', name: 'Tickets' })
  })

  it('shows per-section known and still-learning progress', async () => {
    fetchMock.mockImplementation((input) => {
      const request = input instanceof Request ? input : new Request(String(input))
      if (request.url.includes('/categories'))
        return Promise.resolve(json({ categories: [CATEGORY] }))
      if (request.url.includes('/sections')) return Promise.resolve(json({ sections: [SECTION] }))
      if (request.url.includes('/words'))
        return Promise.resolve(
          json({
            words: [
              nounWord({ knownStatus: 'known', sectionIds: ['s1'] }, 'w1'),
              nounWord({ sectionIds: ['s1'] }, 'w2'),
            ],
            nextCursor: null,
          }),
        )
      return Promise.resolve(json({}))
    })
    renderPage()

    expect(await screen.findByText('1/2 known · 1 learning')).toBeInTheDocument()
    expect(
      screen.getByRole('progressbar', { name: 'At the station learning progress' }),
    ).toHaveAttribute('aria-valuenow', '50')
  })
})
