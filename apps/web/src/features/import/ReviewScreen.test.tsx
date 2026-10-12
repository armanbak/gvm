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

function renderScreen(input: ImportInput, target?: { sectionId: string }) {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter>
        <ReviewScreen input={input} target={target} onImported={() => {}} onReset={() => {}} />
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
    const choices = screen.getByLabelText('What should happen to the copy')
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

  it('blocks import when an edit empties a required field, naming the word', async () => {
    renderScreen(inputOf([aiEntry()]))

    const meaning = await screen.findByLabelText('Main meaning for Bahnhof')
    fireEvent.change(meaning, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 word' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Bahnhof')
    const commits = fetchMock.mock.calls.filter(([input, init]) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      return request.method === 'POST' && request.url.includes('/api/import/commit')
    })
    expect(commits).toHaveLength(0)
  })

  it('maps server issue paths back to row names', async () => {    fetchMock.mockImplementation((input) => {
      const request = input instanceof Request ? input : new Request(String(input))
      if (request.url.includes('/api/import/existing')) {
        return Promise.resolve(jsonResponse({ words: [] }))
      }
      if (request.url.includes('/api/import/commit')) {
        return Promise.resolve(
          jsonResponse(
            {
              error: 'Some fields are invalid.',
              code: 'bad_request',
              issues: [{ path: 'items.0.entry.meanings', message: 'Exactly one main meaning.' }],
            },
            400,
          ),
        )
      }
      return Promise.resolve(jsonResponse({}))
    })
    renderScreen(inputOf([aiEntry()]))

    fireEvent.click(await screen.findByRole('button', { name: 'Import 1 word' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Bahnhof')
    expect(alert).toHaveTextContent('Exactly one main meaning.')
  })

  it('warns when the model was unsure about a word', async () => {
    renderScreen(inputOf([aiEntry({ needsReview: true, reviewNote: 'Plural unconfirmed.' })]))

    expect(await screen.findByText('Check this one')).toBeInTheDocument()
  })

  it('handles every duplicate at once from the header', async () => {
    const first = aiEntry()
    const second = aiEntry({ lemma: 'Haus', details: { article: 'das', plural: 'Häuser' } })
    fetchMock.mockImplementation((input) => {
      const request = input instanceof Request ? input : new Request(String(input))
      if (request.url.includes('/api/import/existing')) {
        return Promise.resolve(
          jsonResponse({
            words: [
              { key: entryKey(first), id: 'w1' },
              { key: entryKey(second), id: 'w2' },
            ],
          }),
        )
      }
      if (request.url.includes('/api/import/commit')) {
        return Promise.resolve(jsonResponse(COMMIT_RESULT))
      }
      return Promise.resolve(jsonResponse({}))
    })
    renderScreen(inputOf([first, second]))

    expect(await screen.findByText('0 of 2 words will be imported')).toBeInTheDocument()
    const bulk = screen.getByLabelText('For all 2 duplicates')
    expect(bulk).toHaveValue('skip')

    fireEvent.change(bulk, { target: { value: 'keepBoth' } })
    expect(screen.getByText('2 of 2 words will be imported')).toBeInTheDocument()
    for (const row of screen.getAllByLabelText('What should happen to the copy')) {
      expect(row).toHaveValue('keepBoth')
    }

    // One row can still disagree with the rest.
    const rows = screen.getAllByLabelText('What should happen to the copy')
    fireEvent.change(rows[0]!, { target: { value: 'replace' } })
    expect(screen.getByLabelText('For all 2 duplicates')).toHaveValue('')
    expect(screen.getByText('Mixed…')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Import 2 words' }))
    await waitFor(async () => expect(await commitItems()).toHaveLength(2))
    expect((await commitItems())[0]).toMatchObject({ choice: 'replace', existingId: 'w1' })
    expect((await commitItems())[1]).toMatchObject({ choice: 'keepBoth', existingId: 'w2' })
  })

  it('reveals compact details per word and opens flagged words by default', async () => {
    renderScreen(
      inputOf([
        aiEntry(),
        aiEntry({
          lemma: 'Haus',
          details: { article: 'das', plural: 'Häuser' },
          meanings: [
            {
              isMain: true,
              persian: 'خانه',
              persianNote: null,
              germanExplanation: 'Ein Gebäude zum Wohnen.',
              preposition: null,
              prepositionCase: null,
              similarWords: [],
              examples: [{ de: 'Das Haus ist groß.' }, { de: 'Wir kaufen ein Haus.' }],
            },
          ],
          needsReview: true,
          reviewNote: 'Plural unconfirmed.',
        }),
      ]),
    )
    await screen.findByText('2 of 2 words will be imported')

    // Flagged words start expanded with their review note visible.
    expect(screen.getByText('Plural unconfirmed.')).toBeInTheDocument()

    // Ordinary words stay collapsed until their Details button is pressed.
    expect(screen.queryByText('Plural: Bahnhöfe')).not.toBeInTheDocument()
    const details = screen.getAllByRole('button', { name: 'Details' })
    expect(details[0]).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(details[0]!)
    expect(details[0]).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Plural: Bahnhöfe')).toBeInTheDocument()
    expect(screen.getByText('— Wo Züge halten.')).toBeInTheDocument()
  })

  it('imports library-only with a notice when the target section is gone', async () => {
    let commits = 0
    fetchMock.mockImplementation((input) => {
      const request = input instanceof Request ? input : new Request(String(input))
      if (request.url.includes('/api/import/existing')) {
        return Promise.resolve(jsonResponse({ words: [] }))
      }
      if (request.url.includes('/api/import/commit')) {
        commits += 1
        if (commits === 1) {
          return Promise.resolve(
            jsonResponse(
              { error: 'That section no longer exists.', code: 'not_found' },
              404,
            ),
          )
        }
        return Promise.resolve(jsonResponse(COMMIT_RESULT))
      }
      return Promise.resolve(jsonResponse({}))
    })
    renderScreen(inputOf([aiEntry()]), { sectionId: 's-gone' })

    fireEvent.click(await screen.findByRole('button', { name: 'Import 1 word' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('1 added')
    expect(dialog).toHaveTextContent('no longer exists')
    // The retry went out without the dead target.
    await waitFor(async () => {
      const bodies: unknown[] = []
      for (const [input, init] of fetchMock.mock.calls) {
        const request = input instanceof Request ? input : new Request(String(input), init)
        if (request.method === 'POST' && request.url.includes('/api/import/commit')) {
          bodies.push(await bodyOf(request))
        }
      }
      expect(bodies).toHaveLength(2)
      expect(bodies[0]).toMatchObject({ target: { sectionId: 's-gone' } })
      expect(bodies[1]).not.toMatchObject({ target: expect.anything() })
    })
  })
})
