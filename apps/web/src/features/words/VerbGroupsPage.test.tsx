import { fireEvent, render, screen } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type StoredWord } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { jsonResponse, nounWord, verbWord } from '../../test/words'
import VerbGroupsPage from './VerbGroupsPage'

/**
 * A separable verb whose stored main verb just repeats the lemma and whose
 * meanings carry no preposition — the shape real entries have.
 */
function plainVerb(lemma: string, persian: string, id: string): StoredWord {
  const base = verbWord({ lemma }, id)
  return {
    ...base,
    details: {
      mainVerb: lemma,
      praeteritum: 'tat',
      partizipPerfekt: 'getan',
      auxiliary: 'haben',
      isReflexive: false,
      reflexiveCase: null,
      isSeparable: true,
    },
    meanings: [
      {
        persian,
        germanExplanation: `Etwas mit ${lemma} tun.`,
        persianNote: null,
        preposition: null,
        prepositionCase: null,
        isMain: true,
        examples: [{ german: `Ich ${lemma} das.` }, { german: `Er ${lemma} es.` }],
      },
    ],
  } as StoredWord
}

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()
let words: unknown[] = []

function renderPage() {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter>
        <VerbGroupsPage />
      </MemoryRouter>
    </Provider>,
  )
}

beforeEach(() => {
  fetchMock.mockReset()
  words = []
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

describe('VerbGroupsPage', () => {
  it('puts abgeben, angeben and aufgeben in one group and the machen verbs in another', async () => {
    words = [
      plainVerb('abgeben', 'تحویل دادن', 'w1'),
      plainVerb('angeben', 'پز دادن', 'w2'),
      plainVerb('aufgeben', 'تسلیم شدن', 'w3'),
      plainVerb('ausmachen', 'خاموش کردن', 'w4'),
      plainVerb('zumachen', 'بستن', 'w5'),
      plainVerb('gehen', 'رفتن', 'w6'),
      nounWord(),
    ]
    renderPage()

    expect(await screen.findByRole('heading', { name: 'geben' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'machen' })).toBeInTheDocument()
    // A lone base form gets no group at all.
    expect(screen.queryByRole('heading', { name: 'gehen' })).toBeNull()
    expect(screen.getByText('3 verbs')).toBeInTheDocument()
    expect(screen.getByText('2 verbs')).toBeInTheDocument()
    // Groups start collapsed: cards stay hidden until the base form opens.
    const toggle = screen.getByRole('button', { name: /geben.*3 verbs/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('تحویل دادن')).toBeNull()
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    // Each verb renders its full library card with meanings visible.
    for (const [lemma, persian] of [
      ['abgeben', 'تحویل دادن'],
      ['angeben', 'پز دادن'],
      ['aufgeben', 'تسلیم شدن'],
    ] as const) {
      expect(screen.getByRole('heading', { name: lemma })).toBeInTheDocument()
      expect(screen.getByText(persian)).toBeInTheDocument()
    }
    expect(screen.getAllByText(/Etwas mit .* tun\./)).toHaveLength(3)
    expect(screen.queryByText('خاموش کردن')).toBeNull()

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('تحویل دادن')).toBeNull()
  })

  it('shows the preposition chip where a meaning has one', async () => {
    words = [verbWord(), plainVerb('abwarten', 'منتظر ماندن', 'w3')]
    renderPage()

    expect(await screen.findByRole('heading', { name: 'warten' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /warten.*2 verbs/ }))
    expect(screen.getByText('auf + Akk.')).toBeInTheDocument()
    expect(screen.getByText('صبر کردن')).toBeInTheDocument()
  })

  it('shows the empty state when there are no verbs', async () => {
    words = [nounWord()]
    renderPage()

    expect(await screen.findByText('No verbs yet')).toBeInTheDocument()
  })

  it('shows no groups when every verb stands alone', async () => {
    words = [plainVerb('gehen', 'رفتن', 'w1'), plainVerb('laufen', 'دویدن', 'w2')]
    renderPage()

    expect(await screen.findByText('No verb groups yet')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'gehen' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'laufen' })).toBeNull()
  })
})
