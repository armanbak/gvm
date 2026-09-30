import { fireEvent, render, screen } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { jsonResponse, nounWord, verbWord } from '../../test/words'
import QuizPage from './QuizPage'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()
let words: unknown[] = [nounWord(), verbWord()]

function renderPage() {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter>
        <QuizPage />
      </MemoryRouter>
    </Provider>,
  )
}

beforeEach(() => {
  fetchMock.mockReset()
  words = [nounWord(), verbWord()]
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(String(input))
    if (request.url.includes('/words')) return Promise.resolve(jsonResponse({ words }))
    if (request.url.includes('/me')) {
      return Promise.resolve(
        jsonResponse({ user: { id: 'u1', name: 'Arman', settings: DEFAULT_SETTINGS } }),
      )
    }
    return Promise.resolve(jsonResponse({ users: [] }))
  })
})

describe('QuizPage', () => {
  it('offers only the modes the library can actually support', async () => {
    renderPage()

    expect(await screen.findByRole('button', { name: /Articles/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /Verb \+ preposition/ })).toBeEnabled()
    expect(screen.getAllByText('1 entry available')).toHaveLength(2)
  })

  it('hides a mode that has no words behind it', async () => {
    words = [nounWord()]
    renderPage()

    expect(await screen.findByRole('button', { name: /Verb \+ preposition/ })).toBeDisabled()
    expect(screen.getByText('No words ready for this one yet')).toBeInTheDocument()
  })

  it('answers an article question and reports the result', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /Articles/ }))

    expect(await screen.findByText('Which article belongs to “Bahnhof”?')).toBeInTheDocument()
    const correct = screen.getByRole('button', { name: /der/ })
    fireEvent.click(correct)

    expect(await screen.findByText('Correct.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /See results/ }))
    expect(await screen.findByText('1 / 1')).toBeInTheDocument()
  })

  it('marks a wrong answer and still reveals the right one', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /Articles/ }))
    await screen.findByText('Which article belongs to “Bahnhof”?')

    fireEvent.click(screen.getByRole('button', { name: /die/ }))

    expect(await screen.findByText('Not quite — the answer is der.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /die/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /der/ })).toBeDisabled()
  })
})
