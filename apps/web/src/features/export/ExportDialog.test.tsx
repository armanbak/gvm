import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { exportWrapperSchema, type ExportQuery } from '@wortschatz/shared'
import { aiEntry, jsonResponse } from '../../test/words'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { ExportDialog } from './ExportDialog'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

const WRAPPER = exportWrapperSchema.parse({
  format: 'wortschatz-export',
  version: 1,
  exportedAt: '2026-01-01T00:00:00.000Z',
  scope: 'backup',
  categories: [],
  words: [aiEntry(), aiEntry({ lemma: 'Haus', details: { article: 'das', plural: 'Häuser' } })],
})

const saved: Blob[] = []
const createObjectURL = vi.fn((blob: Blob | MediaSource) => {
  if (blob instanceof Blob) saved.push(blob)
  return 'blob:test'
})
const revokeObjectURL = vi.fn()

/** jsdom's Blob has no `text()` yet, so read it the way a browser would. */
function blobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

function renderDialog(query: ExportQuery = { scope: 'library' }) {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <ExportDialog open onOpenChange={() => {}} query={query} />
    </Provider>,
  )
}

beforeEach(() => {
  saved.length = 0
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(WRAPPER)))
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(URL, 'createObjectURL')
  Reflect.deleteProperty(URL, 'revokeObjectURL')
})

describe('ExportDialog', () => {
  it('counts the library and hands over a JSON backup', async () => {
    renderDialog()

    expect(await screen.findByText('2 words ready.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Download/ }))

    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1))
    const [blob] = saved
    const json = JSON.parse(await blobText(blob!)) as { scope: string; words: unknown[] }
    expect(json.scope).toBe('backup')
    expect(json.words).toHaveLength(2)
    expect(await screen.findByText(/Downloaded/)).toHaveTextContent('wortschatz-backup-')
  })

  it('switches to a spreadsheet before downloading', async () => {
    renderDialog()

    expect(await screen.findByText('2 words ready.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Spreadsheet (CSV)' }))
    fireEvent.click(screen.getByRole('button', { name: /Download/ }))

    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1))
    // `readAsText` drops the UTF-8 BOM, so the type is what proves it survived.
    expect(saved[0]!.type).toBe('text/csv;charset=utf-8')
    const csv = await blobText(saved[0]!)
    expect(csv.startsWith('lemma,type,article')).toBe(true)
    expect(csv).toContain('Bahnhof')
    expect(csv).toContain('Haus')
    expect(csv).not.toContain('wortschatz-export')
    expect(await screen.findByText(/Downloaded/)).toHaveTextContent('wortschatz-words-')
  })

  it('shows the failure the server sent instead of an empty file', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: 'nope' }, 500)))
    renderDialog()

    expect(await screen.findByText('nope')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Download/ })).toBeDisabled()
  })

  it('requests only the scope it was opened with', async () => {
    renderDialog({ scope: 'section', id: 's1' })

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const [input, init] = fetchMock.mock.calls[0]!
    const request = input instanceof Request ? input : new Request(String(input), init)
    expect(new URL(request.url).search).toBe('?scope=section&id=s1')
    expect(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close' }),
    ).toBeInTheDocument()
  })

  it('hides the scope picker for a whole-library export', async () => {
    renderDialog()

    expect(await screen.findByText('2 words ready.')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Entire library' })).not.toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'This view only' })).not.toBeInTheDocument()
  })

  it('upgrades a scoped export to the entire library and back', async () => {
    const scoped = exportWrapperSchema.parse({
      format: 'wortschatz-export',
      version: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      scope: 'backup',
      categories: [],
      words: [aiEntry()],
    })
    fetchMock.mockImplementation((input) => {
      const request = input instanceof Request ? input : new Request(String(input))
      const params = new URL(request.url).searchParams
      return Promise.resolve(
        jsonResponse(params.get('scope') === 'library' ? WRAPPER : scoped),
      )
    })
    const exportUrls = () =>
      fetchMock.mock.calls
        .map(([input, init]) => {
          const request = input instanceof Request ? input : new Request(String(input), init)
          return request.url
        })
        .filter((url) => url.includes('/api/export'))
    renderDialog({ scope: 'section', id: 's1' })

    // This view only: the scoped payload, picker defaulting to the view.
    expect(await screen.findByText('1 word ready.')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'This view only' })).toHaveAttribute(
      'aria-checked',
      'true',
    )

    fireEvent.click(screen.getByRole('radio', { name: 'Entire library' }))
    expect(await screen.findByText('2 words ready.')).toBeInTheDocument()
    await waitFor(() =>
      expect(exportUrls().some((url) => url.includes('scope=library'))).toBe(true),
    )
    fireEvent.click(screen.getByRole('button', { name: /Download/ }))
    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1))
    expect((JSON.parse(await blobText(saved[0]!)) as { words: unknown[] }).words).toHaveLength(2)

    // Back to the view: the scoped payload again, never the stale library one.
    fireEvent.click(screen.getByRole('radio', { name: 'This view only' }))
    expect(await screen.findByText('1 word ready.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Download/ }))
    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(2))
    expect((JSON.parse(await blobText(saved[1]!)) as { words: unknown[] }).words).toHaveLength(1)
  })
})
