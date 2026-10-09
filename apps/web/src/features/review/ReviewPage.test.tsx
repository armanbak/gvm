import { fireEvent, render, screen } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import ReviewPage from './ReviewPage'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const REVIEW = {
  correctedText: 'Ich habe gestern einen schönen Film gesehen.',
  summary: 'Gute Wortwahl, aber ein Grammatikfehler.',
  grade: { score: 78, examGrade: 3, cefr: 'B1', verdict: 'Solide B1-Leistung.' },
  sections: [{ kind: 'grammar', comment: 'Die Artikel brauchen Übung.', cefr: 'B1' }],
  issues: [
    {
      category: 'grammar',
      original: 'ein schönen Film',
      suggestion: 'einen schönen Film',
      explanation: 'Nach dem Artikel steht -en.',
      severity: 'medium',
    },
  ],
}

let aiResponse: unknown = { review: REVIEW }
let aiStatus = 200

function renderPage() {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter>
        <ReviewPage />
      </MemoryRouter>
    </Provider>,
  )
}

beforeEach(() => {
  fetchMock.mockReset()
  localStorage.clear()
  aiResponse = { review: REVIEW }
  aiStatus = 200
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((input, init) => {
    const request = input instanceof Request ? input : new Request(String(input), init)
    const method = init?.method ?? request.method
    if (request.url.includes('/api/ai') && method === 'POST') {
      return Promise.resolve(json(aiResponse, aiStatus))
    }
    if (request.url.includes('/me')) {
      return Promise.resolve(
        json({ user: { id: 'u1', name: 'Arman', settings: DEFAULT_SETTINGS } }),
      )
    }
    return Promise.resolve(json({}))
  })
})

describe('ReviewPage', () => {
  it('checks a typed text and shows the grade with German corrections', async () => {
    renderPage()
    fireEvent.change(screen.getByLabelText('German text'), {
      target: { value: 'Ich habe gestern ein schönen Film gesehen.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Check my text' }))

    expect(await screen.findByText('Note 3')).toBeInTheDocument()
    expect(screen.getByText('Korrigierter Text')).toBeInTheDocument()
    expect(screen.getByText('einen schönen Film')).toBeInTheDocument()
    expect(screen.getByText('Grammatik')).toBeInTheDocument()
  })

  it('keeps the button disabled until there is a text or a photo', () => {
    renderPage()
    expect(screen.getByRole('button', { name: 'Check my text' })).toBeDisabled()
  })

  it('shows the server message when the examiner fails', async () => {
    aiStatus = 502
    aiResponse = { error: 'The AI answer was malformed', code: 'malformed' }
    renderPage()
    fireEvent.change(screen.getByLabelText('German text'), {
      target: { value: 'Hallo Welt' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Check my text' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The AI answer was malformed')
  })

  it('grades against the chosen target level', async () => {
    const bodies: unknown[] = []
    fetchMock.mockImplementation((input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      const method = init?.method ?? request.method
      if (request.url.includes('/api/ai') && method === 'POST') {
        return request
          .text()
          .then((text) => {
            bodies.push(text ? JSON.parse(text) : null)
          })
          .then(() => json(aiResponse, aiStatus))
      }
      return Promise.resolve(json({}))
    })
    renderPage()
    fireEvent.click(screen.getByRole('radio', { name: 'C1' }))
    fireEvent.change(screen.getByLabelText('German text'), { target: { value: 'Hallo Welt' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check my text' }))

    expect(await screen.findByText('Note 3')).toBeInTheDocument()
    expect(bodies[0]).toMatchObject({ task: 'review_text', targetLevel: 'C1' })
  })
})
