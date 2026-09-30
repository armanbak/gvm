import { fireEvent, render, screen } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import WordEditorPage from './WordEditorPage'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

interface WordPost {
  word: { lemma: string }
  sectionIds: string[]
}

async function wordPosts(): Promise<WordPost[]> {
  const posts: WordPost[] = []
  for (const [input, init] of fetchMock.mock.calls) {
    const request = input instanceof Request ? input : new Request(String(input))
    const method = init?.method ?? request.method
    if (method !== 'POST' || !request.url.includes('/words')) continue
    posts.push((await request.json()) as WordPost)
  }
  return posts
}

function renderEditor(path: string) {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/words/:wordId" element={<WordEditorPage />} />
          <Route path="/words/new" element={<WordEditorPage />} />
          <Route path="/library" element={<p>library</p>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  )
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(String(input))
    return Promise.resolve(
      request.url.includes('/words') && request.method === 'POST'
        ? jsonResponse({ word: {} })
        : jsonResponse({ error: 'Not found' }, 404),
    )
  })
})

function fillValidWord() {
  fireEvent.change(screen.getByLabelText('Word'), { target: { value: 'Bahnhof' } })
  fireEvent.change(screen.getByLabelText('Plural'), { target: { value: 'Bahnhöfe' } })
  fireEvent.change(screen.getByLabelText('Persian meaning'), {
    target: { value: 'ایستگاه قطار' },
  })
  fireEvent.change(screen.getByLabelText('German explanation'), {
    target: { value: 'Wo Züge halten' },
  })
  fireEvent.change(screen.getByLabelText('German example 1'), {
    target: { value: 'Ich warte am Bahnhof.' },
  })
  fireEvent.change(screen.getByLabelText('Persian example 1'), {
    target: { value: 'من در ایستگاه صبر می‌کنم.' },
  })
  fireEvent.change(screen.getByLabelText('German example 2'), {
    target: { value: 'Der Bahnhof ist nah.' },
  })
  fireEvent.change(screen.getByLabelText('Persian example 2'), {
    target: { value: 'ایستگاه نزدیک است.' },
  })
}

describe('WordEditorPage', () => {
  it('refuses to save a word that fails validation', async () => {
    renderEditor('/words/new')

    expect(await screen.findByText('Add word')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(screen.getByText('Some fields still need attention.')).toBeInTheDocument()
    expect(await wordPosts()).toHaveLength(0)
  })

  it('posts the completed word and returns to the library', async () => {
    renderEditor('/words/new')
    await screen.findByText('Add word')
    fillValidWord()

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('library')).toBeInTheDocument()
    const [body] = await wordPosts()
    expect(body?.word.lemma).toBe('Bahnhof')
    expect(body?.sectionIds).toEqual([])
    expect(await screen.findByText('library')).toBeInTheDocument()
  })

  it('switching word type swaps the grammar fields', async () => {
    renderEditor('/words/new')
    await screen.findByText('Add word')

    expect(screen.getByLabelText('Article')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'verb' } })

    expect(screen.queryByLabelText('Article')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Infinitive')).toBeInTheDocument()
    expect(screen.getByLabelText('Partizip II')).toBeInTheDocument()
  })
})
