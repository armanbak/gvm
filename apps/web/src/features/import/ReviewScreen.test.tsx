import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { entryKey, type ImportInput, type ImportItem } from '@wortschatz/shared'
import { aiEntry, jsonResponse } from '../../test/words'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { ReviewScreen } from './ReviewScreen'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

const COMMIT_RESULT = { added: 1, replaced: 0, skipped: 0, linked: 0, categories: 0, sections: 0 }

const bodyCache = new Map<Request, unknown>()

async function bodyOf(request: Request): Promise<unknown> {
  if (bodyCache.has(request)) return bodyCache.get(request)
  const text = await request.text()
  const parsed = text ? (JSON.parse(text) as unknown) : null
  bodyCache.set(request, parsed)
  return parsed
}

async function commitItems(): Promise<ImportItem[]> {
  const call = fetchMock.mock.calls.find(([input, init]) => {
    const request = input instanceof Request ? input : new Request(String(input), init)
    return request.method === 'POST' && request.url.includes('/api/import/commit')
  })
  expect(call).toBeDefined()
  const input = call?.[0]
  const request = input instanceof Request ? input : new Request(String(input), call?.[1])
  return ((await bodyOf(request)) as { items: ImportItem[] }).items
}

function renderScreen(input: ImportInput) {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter>
        <ReviewScreen input={input} onImported={() => {}} onReset={() => {}} />
      </MemoryRouter>
    </Provider>,
  )
}

function inputOf(entries: ImportInput['entries']): ImportInput {
  return { entries, placements: {} }
}

beforeEach(() => {
  fetchMock.mockReset()
  bodyCache.clear()
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(String(input))
    if (request.url.includes('/api/import/existing')) {
      return Promise.resolve(jsonResponse({ words: [] }))
    }
    if (request.url.includes('/api/import/commit')) {
      return Promise.resolve(jsonResponse(COMMIT_RESULT))
    }
    return Promise.resolve(jsonResponse({}))
  })
})

describe('ReviewScreen', () => {
  it('holds a word the library already has back until a choice is made', async () => {
    const duplicate = aiEntry()
    fetchMock.mockImplementation((input) => {
      const request = input instanceof Request ? input : new Request(String(input))
      if (request.url.includes('/api/import/existing')) {
        return Promise.resolve(jsonResponse({ words: [{ key: entryKey(duplicate), id: 'w1' }] }))
      }
      if (request.url.includes('/api/import/commit')) {
        return Promise.resolve(jsonResponse(COMMIT_RESULT))
      }
      return Promise.resolve(jsonResponse({}))
    })
    renderScreen(inputOf([duplicate]))

    expect(await screen.findByText('0 of 1 word will be imported')).toBeInTheDocument()
    expect(screen.getByText('Already in your library')).toBeInTheDocument()
    expect(screen.getByLabelText('Include Bahnhof')).toBeChecked()
    const choices = screen.getByRole('combobox')
    expect(choices).toHaveValue('skip')
    expect(screen.getByRole('button', { name: /Import 0/ })).toBeDisabled()

    fireEvent.change(choices, { target: { value: 'keepBoth' } })
    expect(screen.getByText('1 of 1 word will be imported')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Import 1 word' }))
    await waitFor(async () => expect(await commitItems()).toHaveLength(1))
    expect((await commitItems())[0]).toMatchObject({ choice: 'keepBoth', existingId: 'w1' })
  })

  it('takes every word by default and can clear the whole list', async () => {
    renderScreen(
      inputOf([
        aiEntry(),
        aiEntry({ lemma: 'Haus', details: { article: 'das', plural: 'Häuser' } }),
      ]),
    )

    expect(await screen.findByText('2 of 2 words will be imported')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'None' }))
    expect(screen.getByText('0 of 2 words will be imported')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Import 0/ })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    expect(screen.getByText('2 of 2 words will be imported')).toBeInTheDocument()
  })

  it('sends an edited main meaning instead of the model’s first draft', async () => {
    renderScreen(inputOf([aiEntry()]))

    const meaning = await screen.findByLabelText('Main meaning for Bahnhof')
    fireEvent.change(meaning, { target: { value: 'ایستگاه قطار' } })
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 word' }))

    await waitFor(async () => expect(await commitItems()).toHaveLength(1))
    expect((await commitItems())[0]!.entry.meanings[0]!.persian).toBe('ایستگاه قطار')
  })

  it('warns when the model was unsure about a word', async () => {
    renderScreen(inputOf([aiEntry({ needsReview: true, reviewNote: 'Plural unconfirmed.' })]))

    expect(await screen.findByText('Check this one')).toBeInTheDocument()
  })
})
