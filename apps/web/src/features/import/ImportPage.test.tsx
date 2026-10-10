import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { scopeReducer } from '../scope/scopeSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { aiEntry, jsonResponse, nounWord } from '../../test/words'
import ImportPage from './ImportPage'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

const ENTRY = aiEntry()

const NEW_BACKUP = {
  format: 'wortschatz-export',
  version: 1,
  exportedAt: '2026-01-01T00:00:00.000Z',
  scope: 'backup',
  categories: [{ name: 'Travel', color: 'teal', sections: [{ name: 'Station', words: [ENTRY] }] }],
  words: [],
}

const OLD_BACKUP = {
  version: 'wortschatz-export/v1',
  exportedAt: '2026-01-01T00:00:00.000Z',
  categories: [{ id: 'c1', name: 'Travel', color: 'teal', sortOrder: 0 }],
  sections: [{ id: 's1', categoryId: 'c1', name: 'Station', sortOrder: 0 }],
  words: [{ ...nounWord(), id: 'w1', sectionIds: ['s1'] }],
}

const COMMIT_RESULT = { added: 1, replaced: 0, skipped: 0, linked: 0, categories: 0, sections: 0 }

const bodyCache = new Map<Request, unknown>()

async function bodyOf(request: Request): Promise<unknown> {
  if (bodyCache.has(request)) return bodyCache.get(request)
  const text = await request.text()
  const parsed = text ? (JSON.parse(text) as unknown) : null
  bodyCache.set(request, parsed)
  return parsed
}

async function postsTo(path: string): Promise<unknown[]> {
  const out: unknown[] = []
  for (const [input, init] of fetchMock.mock.calls) {
    const request = input instanceof Request ? input : new Request(String(input), init)
    if ((init?.method ?? request.method) !== 'POST' || !request.url.includes(path)) continue
    out.push(await bodyOf(request))
  }
  return out
}

/**
 * Radix activates a tab on pointer/mouse-down, not on click, so all three have
 * to be sent for a programmatic activation to look like a real press.
 */
function activateTab(name: string): void {
  const trigger = screen.getByRole('tab', { name })
  fireEvent.pointerDown(trigger)
  fireEvent.mouseDown(trigger)
  fireEvent.click(trigger)
}

function renderPage(
  preloadedScope?: { scope: 'all' | 'category' | 'section'; id?: string },
  settings: Partial<typeof DEFAULT_SETTINGS> = {},
) {
  const store = configureStore({
    reducer: {
      settings: settingsReducer,
      scope: scopeReducer,
      [apiSlice.reducerPath]: apiSlice.reducer,
    },
    preloadedState: {
      scope: preloadedScope ?? { scope: 'all' as const },
      settings: { ...DEFAULT_SETTINGS, ...settings },
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter>
        <ImportPage />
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
    if (request.url.includes('/api/ai')) return Promise.resolve(jsonResponse({ words: [ENTRY] }))
    if (request.method === 'POST' && request.url.includes('/api/import/commit')) {
      return Promise.resolve(jsonResponse(COMMIT_RESULT))
    }
    if (request.method === 'POST' && request.url.includes('/api/backup')) {
      return Promise.resolve(jsonResponse({ categories: 1, sections: 1, words: 1, skipped: 0 }))
    }
    if (request.url.includes('/api/export')) {
      return Promise.resolve(
        jsonResponse({ format: 'wortschatz-export', version: 1, categories: [], words: [] }),
      )
    }
    return Promise.resolve(jsonResponse({ words: [], categories: [], sections: [] }))
  })
})

describe('ImportPage', () => {
  it('opens the export dialog and offers the three ways in', async () => {
    renderPage()

    expect(screen.getByRole('tab', { name: 'AI answer' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Word list' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Backup file' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Backup file \(JSON\)/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('radio', { name: 'Backup (JSON)' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(await within(dialog).findByText('0 words ready.')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
  })

  it('refuses a pasted answer that fails validation', async () => {
    renderPage()

    fireEvent.change(screen.getByLabelText('Paste the AI answer'), {
      target: { value: '{not json' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Check it' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('json')
    expect(await postsTo('/api/import/commit')).toHaveLength(0)
  })

  it('imports a valid pasted answer', async () => {
    renderPage()

    fireEvent.change(screen.getByLabelText('Paste the AI answer'), {
      target: { value: JSON.stringify({ words: [ENTRY] }) },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Check it' }))

    expect(await screen.findByText('1 of 1 word will be imported')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 word' }))

    await waitFor(async () => expect(await postsTo('/api/import/commit')).toHaveLength(1))
    const [body] = await postsTo('/api/import/commit')
    expect(body).toMatchObject({ items: [{ entry: { lemma: 'Bahnhof' }, choice: 'add' }] })
    expect(await screen.findByRole('dialog')).toHaveTextContent(
      '1 added · 0 replaced · 0 skipped · 0 linked',
    )
  })

  it('sends a word list to the model ten at a time', async () => {
    renderPage()
    activateTab('Word list')

    fireEvent.change(screen.getByLabelText('German words'), { target: { value: 'Haus\nBaum' } })
    expect(screen.getByText('2 words to look up')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Fill them in with AI' }))
    await waitFor(async () => {
      const ai = await postsTo('/api/ai')
      expect(ai[0]).toMatchObject({ task: 'generate', words: ['Haus', 'Baum'] })
    })
  })

  it('reports duplicates removed before anything is sent', async () => {
    renderPage()
    activateTab('Word list')

    fireEvent.change(screen.getByLabelText('German words'), {
      target: { value: 'Haus\nhaus\nHaus' },
    })
    expect(screen.getByText('1 word to look up, 2 duplicates removed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fill them in with AI' })).toBeEnabled()
  })

  it('restores a pasted backup in replace mode once REPLACE is typed', async () => {
    renderPage()
    activateTab('Backup file')

    fireEvent.change(screen.getByLabelText('Paste the backup'), {
      target: { value: JSON.stringify(OLD_BACKUP) },
    })

    expect(await screen.findByText(/1 word · 1 category · 1 section/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Replace' }))
    fireEvent.click(screen.getByRole('button', { name: /Replace everything/ }))

    const dialog = await screen.findByRole('alertdialog')
    fireEvent.change(within(dialog).getByLabelText('Type REPLACE to confirm'), {
      target: { value: 'REPLACE' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replace everything' }))

    await waitFor(async () => {
      const requests = await postsTo('/api/backup')
      expect(requests[0]).toMatchObject({ mode: 'replace' })
    })
    expect(await screen.findByRole('status')).toHaveTextContent('Replaced your library with 1 word')
  })

  it('merges a current backup through the review list', async () => {
    renderPage()
    activateTab('Backup file')

    fireEvent.change(screen.getByLabelText('Paste the backup'), {
      target: { value: JSON.stringify(NEW_BACKUP) },
    })

    expect(await screen.findByText(/1 word · 1 category · 1 section/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Review 1 word to merge' }))

    expect(await screen.findByText('1 of 1 word will be imported')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 word' }))

    await waitFor(async () => expect(await postsTo('/api/import/commit')).toHaveLength(1))
    const [mergedBody] = await postsTo('/api/import/commit')
    expect(mergedBody).toMatchObject({
      items: [{ placements: [{ category: 'Travel', section: 'Station' }] }],
    })
    expect(await screen.findByRole('dialog')).toHaveTextContent('1 added')
  })

  it('files a word list into the picked section on import', async () => {
    fetchMock.mockImplementation((input) => {
      const request = input instanceof Request ? input : new Request(String(input))
      if (request.url.includes('/api/ai')) return Promise.resolve(jsonResponse({ words: [ENTRY] }))
      if (request.method === 'POST' && request.url.includes('/api/import/commit')) {
        return Promise.resolve(jsonResponse(COMMIT_RESULT))
      }
      if (request.url.includes('/api/categories')) {
        return Promise.resolve(
          jsonResponse({
            categories: [{ id: 'c1', name: 'Travel', color: 'teal', sortOrder: 0 }],
          }),
        )
      }
      if (request.url.includes('/api/sections')) {
        return Promise.resolve(
          jsonResponse({
            sections: [{ id: 's1', categoryId: 'c1', name: 'Station', sortOrder: 0 }],
          }),
        )
      }
      return Promise.resolve(jsonResponse({ words: [], categories: [], sections: [] }))
    })
    renderPage()
    activateTab('Word list')

    fireEvent.change(await screen.findByLabelText('File into section'), {
      target: { value: 's1' },
    })
    fireEvent.change(screen.getByLabelText('German words'), { target: { value: 'Bahnhof' } })
    fireEvent.click(screen.getByRole('button', { name: 'Fill them in with AI' }))

    expect(await screen.findByText('1 of 1 word will be imported')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 word' }))

    await waitFor(async () => expect(await postsTo('/api/import/commit')).toHaveLength(1))
    const [body] = await postsTo('/api/import/commit')
    expect(body).toMatchObject({ target: { sectionId: 's1' } })
  })

  it('defaults the word list target to the browsed section', async () => {
    fetchMock.mockImplementation((input) => {
      const request = input instanceof Request ? input : new Request(String(input))
      if (request.url.includes('/api/ai')) return Promise.resolve(jsonResponse({ words: [ENTRY] }))
      if (request.method === 'POST' && request.url.includes('/api/import/commit')) {
        return Promise.resolve(jsonResponse(COMMIT_RESULT))
      }
      if (request.url.includes('/api/categories')) {
        return Promise.resolve(
          jsonResponse({
            categories: [{ id: 'c1', name: 'Travel', color: 'teal', sortOrder: 0 }],
          }),
        )
      }
      if (request.url.includes('/api/sections')) {
        return Promise.resolve(
          jsonResponse({
            sections: [{ id: 's1', categoryId: 'c1', name: 'Station', sortOrder: 0 }],
          }),
        )
      }
      return Promise.resolve(jsonResponse({ words: [], categories: [], sections: [] }))
    })
    renderPage({ scope: 'section', id: 's1' })
    activateTab('Word list')

    await waitFor(() =>
      expect(screen.getByLabelText('File into section') as HTMLSelectElement).toHaveValue('s1'),
    )
    fireEvent.change(screen.getByLabelText('German words'), { target: { value: 'Bahnhof' } })
    fireEvent.click(screen.getByRole('button', { name: 'Fill them in with AI' }))

    expect(await screen.findByText('1 of 1 word will be imported')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 word' }))

    await waitFor(async () => expect(await postsTo('/api/import/commit')).toHaveLength(1))
    const [body] = await postsTo('/api/import/commit')
    expect(body).toMatchObject({ target: { sectionId: 's1' } })
  })

  it('keeps retried words in review and commits them all', async () => {
    fetchMock.mockImplementation(async (input) => {
      const request = input instanceof Request ? input : new Request(String(input))
      if (request.url.includes('/api/ai')) {
        // Partial: only the first word of each batch comes back.
        const body = (await bodyOf(request)) as { words?: string[] }
        const first = body.words?.[0] ?? 'Bahnhof'
        return Promise.resolve(jsonResponse({ words: [aiEntry({ lemma: first })] }))
      }
      if (request.method === 'POST' && request.url.includes('/api/import/commit')) {
        return Promise.resolve(jsonResponse(COMMIT_RESULT))
      }
      return Promise.resolve(jsonResponse({ words: [], categories: [], sections: [] }))
    })
    // Five per request: 12 words go out as 5 + 5 + 2.
    renderPage(undefined, { aiBatchSize: 5 })
    activateTab('Word list')

    const twelve = Array.from({ length: 12 }, (_, i) => `wort${i + 1}`)
    fireEvent.change(screen.getByLabelText('German words'), { target: { value: twelve.join('\n') } })
    fireEvent.click(screen.getByRole('button', { name: 'Fill them in with AI' }))

    expect(await screen.findByText('9 words did not come back.')).toBeInTheDocument()
    expect(await screen.findByText('3 of 3 words will be imported')).toBeInTheDocument()

    // Retry appends: earlier words stay, the retried one joins them.
    fireEvent.click(screen.getByRole('button', { name: 'Retry failed words' }))
    await waitFor(async () => expect((await postsTo('/api/ai')).length).toBe(5))
    expect(await screen.findByText('5 of 5 words will be imported')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Import 5 words' }))
    await waitFor(async () => expect(await postsTo('/api/import/commit')).toHaveLength(1))
    const [commit] = await postsTo('/api/import/commit')
    expect((commit as { items: unknown[] }).items).toHaveLength(5)
  })
})
