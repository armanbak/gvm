import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { WordListPanel } from './WordListPanel'

vi.mock('../review/imageDownscale', () => ({
  downscaleImage: vi.fn(async () => ({
    mimeType: 'image/jpeg',
    data: 'photo-bytes',
    width: 800,
    height: 600,
    previewUrl: 'blob:preview',
  })),
}))

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

async function bodyOf(input: FetchArgs[0], init?: FetchArgs[1]): Promise<unknown> {
  const request = input instanceof Request ? input.clone() : new Request(String(input), init)
  const text = await request.text()
  return text ? (JSON.parse(text) as unknown) : null
}

function renderPanel() {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
    preloadedState: { settings: DEFAULT_SETTINGS },
  })
  render(
    <Provider store={store}>
      <WordListPanel />
    </Provider>,
  )
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation(async (input, init) => {
    const request = input instanceof Request ? input : new Request(String(input), init)
    if (request.url.includes('/api/categories')) return json({ categories: [] })
    if (request.url.includes('/api/sections')) return json({ sections: [] })
    if (request.url.includes('/api/ai')) {
      const body = (await bodyOf(input, init)) as { task?: string }
      if (body.task === 'extract_words') {
        return json({
          extraction: { words: [{ word: 'gebe', context: 'Ich gebe nicht auf' }] },
        })
      }
      return json({ words: [] })
    }
    return json({})
  })
})

describe('WordListPanel photo import', () => {
  it('appends extracted words and sends their sentence to the model', async () => {
    renderPanel()

    const input = screen.getByLabelText('Photo of your text')
    fireEvent.change(input, {
      target: { files: [new File(['photo'], 'page.jpg', { type: 'image/jpeg' })] },
    })
    expect(await screen.findByAltText('Uploaded text photo')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Read words from photo' }))
    expect(await screen.findByText('Added 1 word from the photo.')).toBeInTheDocument()
    // The highlighted finite form becomes the real infinitive and is kept as a
    // separate photo entry instead of being pasted into the textarea.
    expect(screen.getByLabelText('German words')).toHaveValue('')
    expect(screen.getByRole('list', { name: 'Words from the photo' })).toHaveTextContent('aufgeben')

    fireEvent.click(screen.getByRole('button', { name: 'Fill them in with AI' }))
    await waitFor(async () => {
      const bodies: unknown[] = []
      for (const [input, init] of fetchMock.mock.calls) {
        const request = input instanceof Request ? input : new Request(String(input), init)
        const method = init?.method ?? request.method
        if (!request.url.includes('/api/ai') || method !== 'POST') continue
        bodies.push(await bodyOf(input, init))
      }
      expect(bodies).toContainEqual(
        expect.objectContaining({
          task: 'generate',
          words: ['aufgeben'],
          contexts: ['Ich gebe nicht auf'],
        }),
      )
    })
  })

  it('keeps a highlighted sentence with commas as one entry', async () => {
    const sentence = 'Ich lerne Deutsch, weil ich in Berlin lebe.'
    fetchMock.mockImplementation(async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      if (request.url.includes('/api/categories')) return json({ categories: [] })
      if (request.url.includes('/api/sections')) return json({ sections: [] })
      if (request.url.includes('/api/ai')) {
        const body = (await bodyOf(input, init)) as { task?: string }
        if (body.task === 'extract_words') {
          return json({ extraction: { words: [{ word: sentence, context: sentence }] } })
        }
        return json({ words: [] })
      }
      return json({})
    })
    renderPanel()

    const input = screen.getByLabelText('Photo of your text')
    fireEvent.change(input, {
      target: { files: [new File(['photo'], 'page.jpg', { type: 'image/jpeg' })] },
    })
    expect(await screen.findByAltText('Uploaded text photo')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Read words from photo' }))
    expect(await screen.findByText('Added 1 word from the photo.')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Words from the photo' })).toHaveTextContent(sentence)

    fireEvent.click(screen.getByRole('button', { name: `Remove ${sentence} from the word list` }))
    expect(screen.queryByRole('list', { name: 'Words from the photo' })).not.toBeInTheDocument()
  })
})
