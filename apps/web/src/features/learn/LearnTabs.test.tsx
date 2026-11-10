import { fireEvent, render, screen } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiSlice } from '../api/apiSlice'
import { scopeReducer } from '../scope/scopeSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { jsonResponse, nounWord, verbWord } from '../../test/words'
import LearnTabs from './LearnTabs'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

function renderTabs(initialEntry = '/learn') {
  const store = configureStore({
    reducer: {
      settings: settingsReducer,
      scope: scopeReducer,
      [apiSlice.reducerPath]: apiSlice.reducer,
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <LearnTabs />
      </MemoryRouter>
    </Provider>,
  )
}

beforeEach(() => {
  fetchMock.mockReset()
  localStorage.clear()
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(String(input))
    if (request.url.includes('/words/actions'))
      return Promise.resolve(jsonResponse({ affected: 1, deleted: 0, unlinked: 0 }))
    if (request.url.includes('/words')) {
      return Promise.resolve(
        jsonResponse({
          words: [
            nounWord(),
            verbWord(),
            verbWord(
              {
                lemma: 'abwarten',
                details: {
                  mainVerb: 'warten',
                  praeteritum: 'wartete ab',
                  partizipPerfekt: 'abgewartet',
                  auxiliary: 'haben',
                  isReflexive: false,
                  reflexiveCase: null,
                  isSeparable: true,
                },
              },
              'w3',
            ),
          ],
          nextCursor: null,
        }),
      )
    }
    if (request.url.includes('/categories')) {
      return Promise.resolve(
        jsonResponse({ categories: [{ id: 'c1', name: 'Reise', color: 'sand', sortOrder: 0 }] }),
      )
    }
    if (request.url.includes('/sections')) {
      return Promise.resolve(
        jsonResponse({ sections: [{ id: 's1', categoryId: 'c1', name: 'Unterwegs', sortOrder: 0 }] }),
      )
    }
    return Promise.resolve(jsonResponse({ error: 'Not found' }, 404))
  })
})

describe('LearnTabs', () => {
  // Three tab chunks load lazily; under a full-suite run the transforms take a while.
  it('starts on practice and switches to quiz and verbs', { timeout: 25000 }, async () => {
    renderTabs()

    expect(await screen.findByRole('tab', { name: 'Practice' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(await screen.findByText('Still learning', {}, { timeout: 20000 })).toBeInTheDocument()

    const quiz = screen.getByRole('tab', { name: 'Quiz' })
    fireEvent.pointerDown(quiz)
    fireEvent.mouseDown(quiz)
    fireEvent.click(quiz)
    expect(await screen.findByText('Articles')).toBeInTheDocument()

    const verbs = screen.getByRole('tab', { name: 'Verbs' })
    fireEvent.pointerDown(verbs)
    fireEvent.mouseDown(verbs)
    fireEvent.click(verbs)
    expect(await screen.findByText('2 verbs')).toBeInTheDocument()
  })

  it('opens the tab from the URL', async () => {
    renderTabs('/learn?tab=verbs')
    expect(await screen.findByRole('tab', { name: 'Verbs' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(await screen.findByText('2 verbs')).toBeInTheDocument()
  })
})
