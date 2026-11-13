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

const SPEECH = {
  transcript: 'Ich koche gern, weil es mich entspannt.',
  summary: 'Klare Aussprache, ein Grammatikfehler.',
  grade: { score: 82, examGrade: 2, cefr: 'B1', verdict: 'Gute B1-Leistung.' },
  sections: [{ kind: 'pronunciation', comment: 'Die Endungen sind oft zu kurz.', cefr: 'B1' }],
  issues: [],
  followUps: ['Warum kochst du gern?'],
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

  it('switches to speaking practice and checks an uploaded recording', async () => {
    aiResponse = { speech: SPEECH }
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn(() => 'blob:recording'),
      configurable: true,
    })
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true })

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
    fireEvent.click(screen.getByRole('radio', { name: 'Sprechen' }))
    expect(screen.queryByLabelText('German text')).not.toBeInTheDocument()

    const file = new File([new Uint8Array([1, 2, 3])], 'talk.webm', { type: 'audio/webm' })
    fireEvent.change(screen.getByLabelText(/upload a recording/i), {
      target: { files: [file] },
    })

    expect(await screen.findByLabelText('Your recording')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Check my speaking' }))

    expect(await screen.findByLabelText('Speaking result')).toBeInTheDocument()
    expect(await screen.findByText('Note 2')).toBeInTheDocument()
    expect(screen.getByText('Transkript')).toBeInTheDocument()
    expect(bodies[0]).toMatchObject({
      task: 'speak_review',
      speechMode: 'presentation',
      examLevel: 'B1',
      examProvider: 'goethe',
      audio: { mimeType: 'audio/webm', data: 'AQID' },
    })
  })

  it('generates a speaking topic and sends it to the examiner', async () => {
    aiResponse = { speech: SPEECH }
    const speakingPrompt = {
      topic: 'Mein Lieblingsort',
      situation: 'Du hältst eine kurze Präsentation in deinem Deutschkurs.',
      points: ['Beschreibe den Ort.', 'Berichte von deinen Erfahrungen.'],
      minutes: 3,
    }
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn(() => 'blob:recording'),
      configurable: true,
    })
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true })

    const bodies: unknown[] = []
    fetchMock.mockImplementation((input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      const method = init?.method ?? request.method
      if (request.url.includes('/api/ai') && method === 'POST') {
        return request.text().then((text) => {
          const body = text ? (JSON.parse(text) as { task?: string }) : null
          bodies.push(body)
          return json(body?.task === 'speaking_prompt' ? { speaking: speakingPrompt } : aiResponse)
        })
      }
      return Promise.resolve(json({}))
    })

    renderPage()
    fireEvent.click(screen.getByRole('radio', { name: 'Sprechen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Generate topic' }))

    expect(await screen.findByText('Mein Lieblingsort')).toBeInTheDocument()
    expect(screen.getByRole('timer')).toHaveTextContent('3:00')

    const file = new File([new Uint8Array([1, 2, 3])], 'talk.webm', { type: 'audio/webm' })
    fireEvent.change(screen.getByLabelText(/upload a recording/i), {
      target: { files: [file] },
    })
    expect(await screen.findByLabelText('Your recording')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Check my speaking' }))

    expect(await screen.findByLabelText('Speaking result')).toBeInTheDocument()
    const speakBody = bodies.find((body) => (body as { task?: string }).task === 'speak_review')
    expect(speakBody).toMatchObject({
      task: 'speak_review',
      examTheme: 'Mein Lieblingsort',
    })
  })
})
