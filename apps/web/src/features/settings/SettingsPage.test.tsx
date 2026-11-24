import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from './settingsSlice'
import { SessionGate } from '../account/SessionGate'
import SettingsPage from './SettingsPage'

type FetchArgs = Parameters<typeof fetch>
const fetchMock = vi.fn<(input: FetchArgs[0], init?: FetchArgs[1]) => Promise<Response>>()

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const PROFILE = {
  id: 'u1',
  name: 'Arman',
  settings: DEFAULT_SETTINGS,
}

function renderPage() {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/settings']}>
        <SessionGate>
          <SettingsPage />
        </SessionGate>
      </MemoryRouter>
    </Provider>,
  )
  return store
}

/** Settings are split into tabs; AI, player and account controls live behind one. */
function openTab(name: 'Interface' | 'AI' | 'Player' | 'Read' | 'Account') {
  const tabs = screen.getByRole('radiogroup', { name: 'Settings section' })
  fireEvent.click(within(tabs).getByRole('radio', { name }))
}

/** Bodies can only be read once, so each Request's payload is memoised. */
const bodyCache = new Map<Request, unknown>()

async function bodyOf(request: Request): Promise<unknown> {
  if (bodyCache.has(request)) return bodyCache.get(request)
  const text = await request.text()
  const parsed = text ? (JSON.parse(text) as unknown) : null
  bodyCache.set(request, parsed)
  return parsed
}

/** Every mutating call the page makes, as `{ path, method, body }`. */
async function mutations(): Promise<{ path: string; method: string; body: unknown }[]> {
  const out: { path: string; method: string; body: unknown }[] = []
  for (const [input, init] of fetchMock.mock.calls) {
    const request = input instanceof Request ? input : new Request(String(input), init)
    const method = init?.method ?? request.method
    if (method === 'GET') continue
    out.push({ path: new URL(request.url).pathname, method, body: await bodyOf(request) })
  }
  return out
}

beforeEach(() => {
  fetchMock.mockReset()
  bodyCache.clear()
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(String(input))
    if (request.method === 'GET' && request.url.includes('/me')) {
      return Promise.resolve(json({ user: PROFILE }))
    }
    if (request.method === 'GET' && request.url.includes('/users')) {
      return Promise.resolve(json({ users: [PROFILE] }))
    }
    return Promise.resolve(json({ user: PROFILE }))
  })
})

describe('SettingsPage', () => {
  it('renders the appearance, AI, data and account sections', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByText('Appearance')).toBeInTheDocument()
    expect(screen.queryByText('Your data')).not.toBeInTheDocument()

    openTab('AI')
    expect(screen.getByRole('heading', { name: 'AI' })).toBeInTheDocument()
    expect(screen.getByLabelText('Default model')).toHaveValue('gemini-3.5-flash-lite')

    openTab('Account')
    expect(screen.getByText('Your data')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Manage categories and sections' })).toHaveAttribute(
      'href',
      '/categories',
    )
  })

  it('reorders and hides navigation destinations', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })

    fireEvent.click(screen.getByRole('button', { name: 'Move Learn up' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Show Library' }))
    expect(screen.getByRole('switch', { name: 'Show Library' })).toHaveAttribute(
      'aria-checked',
      'false',
    )

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    const body = saves[0]?.body as Settings
    expect(body.navOrder.slice(0, 3)).toEqual(['library', 'learn', 'read'])
    expect(body.hiddenNavItems).toEqual(['library'])
  })

  it('pushes a changed preference to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })

    fireEvent.click(screen.getByRole('switch', { name: 'Show Persian text' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect(saves).toHaveLength(1)
    expect(saves[0]?.path).toBe('/api/me')
    expect((saves[0]?.body as Settings).showPersian).toBe(false)
    expect((saves[0]?.body as Settings).theme).toBe('system')
  })

  it('turns the theme studio off for the classic design', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })

    expect(screen.getByText('Theme presets')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('switch', { name: 'Classic design' }))

    await waitFor(() => {
      expect(screen.queryByText('Theme presets')).not.toBeInTheDocument()
    })
    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves.length).toBeGreaterThan(0)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves.at(-1)?.body as Settings).classicDesign).toBe(true)
  })

  it('pushes the typeface choice to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })

    const fonts = screen.getByRole('radiogroup', { name: 'Interface font' })
    fireEvent.click(within(fonts).getByRole('radio', { name: 'Manrope' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).fontFamily).toBe('manrope')
  })
  it('keeps learning typography separate from the interface', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })

    const learning = screen.getByRole('radiogroup', { name: 'Learning font' })
    fireEvent.click(within(learning).getByRole('radio', { name: 'Lora' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves.length).toBeGreaterThan(0)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    const body = saves.at(-1)?.body as Settings
    expect(body.contentFontFamily).toBe('lora')
    expect(body.fontFamily).toBe('inter')
  })

  it('pushes the highlight color to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })

    fireEvent.click(screen.getByRole('radio', { name: 'Green' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).highlightColor).toBe('green')
  })

  it('pushes the player color theme to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('Player')

    fireEvent.change(screen.getByLabelText('Player color theme'), {
      target: { value: 'midnight' },
    })

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).playerTheme).toBe('midnight')
  })

  it('pushes the subtitle-follow preference to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('Player')

    fireEvent.click(screen.getByRole('switch', { name: 'Follow current subtitle line' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).subtitleFollow).toBe(false)
  })

  it('pushes the lemma-form choice to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('AI')

    fireEvent.click(screen.getByRole('radio', { name: 'Everything as base form' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).lemmaForm).toBe('base')
  })

  it('pushes the empty-fields preference to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('AI')

    fireEvent.click(screen.getByRole('switch', { name: 'Accept empty fields from AI' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).flexibleFields).toBe(false)
  })

  it('pushes the action-button lock to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })

    fireEvent.click(screen.getByRole('switch', { name: 'Lock action button to bottom-right' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).fabLocked).toBe(false)
  })

  it('pushes the words-per-request choice to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('AI')

    fireEvent.change(screen.getByLabelText('Words per AI request'), {
      target: { value: '3' },
    })

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).aiBatchSize).toBe(3)
  })

  it('pushes the words-per-page choice to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })

    fireEvent.change(screen.getByLabelText('Words per page'), {
      target: { value: 'all' },
    })

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).wordsPerPage).toBe(-1)
  })

  it('pushes the auto-fetch batch choice to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('Player')

    fireEvent.change(screen.getByLabelText('Auto-fetch batch size'), {
      target: { value: '3' },
    })

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).autoFetchBatchSize).toBe(3)
  })

  it('turns off automatic queue meaning fetch', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('Player')

    fireEvent.click(screen.getByRole('switch', { name: 'Auto-fetch full meanings' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).autoFetchMeanings).toBe(false)
  })

  it('saves the base-form and particle recognition choice', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('Player')

    fireEvent.click(
      screen.getByRole('switch', { name: 'Recognize base forms, phrases and verb particles' }),
    )

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).formHints).toBe(true)
  })

  it('pushes the reading prefetch choices to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('Read')

    fireEvent.change(screen.getByLabelText('Keep this many words ready'), {
      target: { value: '100' },
    })
    fireEvent.click(screen.getByRole('switch', { name: 'Prefetch upcoming reading words' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves.length).toBeGreaterThanOrEqual(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    const last = saves[saves.length - 1]?.body as Settings
    expect(last.readingPrefetchAheadWords).toBe(100)
    expect(last.readingPrefetch).toBe(false)
  })

  it('pushes the temperature and thinking choices to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('AI')

    fireEvent.change(screen.getByLabelText('AI temperature'), {
      target: { value: '0.5' },
    })
    fireEvent.click(screen.getByRole('radio', { name: 'High' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves.length).toBeGreaterThanOrEqual(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    const last = saves[saves.length - 1]?.body as Settings
    expect(last.temperature).toBe(0.5)
    expect(last.thinkingLevel).toBe('high')
  })

  it('pushes the prompt version choice to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('AI')

    fireEvent.click(screen.getByRole('radio', { name: 'Classic' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).promptVersion).toBe('classic')
  })

  it('pushes the video subtitle choices to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('Player')

    fireEvent.click(screen.getByRole('radio', { name: 'Lines below' }))
    fireEvent.change(screen.getByLabelText('Subtitle lines'), {
      target: { value: '5' },
    })
    fireEvent.click(screen.getByRole('switch', { name: 'Blur the video behind subtitles' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves.length).toBeGreaterThanOrEqual(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    const last = saves[saves.length - 1]?.body as Settings
    expect(last.subtitleMode).toBe('lines')
    expect(last.subtitleLines).toBe(5)
    expect(last.subtitleBlur).toBe(false)
  })

  it('pushes the subtitle tap choice to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('Player')

    fireEvent.click(screen.getByRole('radio', { name: 'Persian + queue' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).subtitleTap).toBe('persian')
  })

  it('pushes the Persian prefetch choices to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('Player')

    fireEvent.change(screen.getByLabelText('Prefetch from level'), { target: { value: 'C1' } })
    fireEvent.change(screen.getByLabelText('Keep next minutes ready'), {
      target: { value: '5' },
    })
    fireEvent.click(screen.getByRole('switch', { name: 'Prefetch upcoming Persian' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves.length).toBeGreaterThanOrEqual(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    const last = saves[saves.length - 1]?.body as Settings
    expect(last.prefetchPersian).toBe(false)
    expect(last.prefetchMinLevel).toBe('C1')
    expect(last.prefetchLookaheadMinutes).toBe(5)
  })

  it('pushes the bubble translation model to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('Player')

    fireEvent.change(screen.getByLabelText('Bubble translation model'), {
      target: { value: 'gemini-3.8-flash' },
    })

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).bubbleModel).toBe('gemini-3.8-flash')
  })

  it('pushes the entry length choices to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('AI')

    fireEvent.change(screen.getByLabelText('Example length'), {
      target: { value: 'short' },
    })
    fireEvent.change(screen.getByLabelText('Examples per meaning'), {
      target: { value: '2' },
    })

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves.length).toBeGreaterThanOrEqual(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    const last = saves[saves.length - 1]?.body as Settings
    expect(last.exampleLength).toBe('short')
    expect(last.examplesPerMeaning).toBe(2)
  })

  it('hides the length options while the classic prompt is active', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('AI')

    expect(screen.getByLabelText('Examples per meaning')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Classic' }))

    await waitFor(() => {
      expect(screen.queryByLabelText('Examples per meaning')).toBeNull()
    })
    expect(screen.queryByLabelText('Example length')).toBeNull()
    expect(screen.queryByLabelText('Explanation length')).toBeNull()

    fireEvent.click(screen.getByRole('radio', { name: 'Detailed' }))
    expect(await screen.findByLabelText('Examples per meaning')).toBeInTheDocument()
    expect(screen.getByLabelText('Example length')).toBeInTheDocument()
    expect(screen.getByLabelText('Explanation length')).toBeInTheDocument()
  })

  it('shows no help buttons', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })

    expect(screen.queryByRole('button', { name: /Help:/ })).toBeNull()
  })

  it('hides delete behind the exact profile name', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('Account')

    const button = screen.getByRole('button', { name: /Delete this account/ })
    expect(button).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Type your profile name to confirm'), {
      target: { value: 'Arman' },
    })
    expect(button).toBeEnabled()
  })

  it('pushes the duplicates visibility toggle to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })

    fireEvent.click(screen.getByRole('switch', { name: 'Show duplicates button' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).showDuplicates).toBe(false)
  })

  it('pushes the profile-switcher visibility toggle to the account', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })

    fireEvent.click(screen.getByRole('switch', { name: 'Profile switcher in quick menu' }))

    await waitFor(async () => {
      const saves = (await mutations()).filter((call) => call.method === 'PUT')
      expect(saves).toHaveLength(1)
    })
    const saves = (await mutations()).filter((call) => call.method === 'PUT')
    expect((saves[0]?.body as Settings).showQuickAccounts).toBe(false)
  })

  it('signing out asks for confirmation first', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Settings' })
    openTab('Account')

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Your words stay on this profile.')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign out' }))
    await waitFor(async () => {
      const posts = (await mutations()).filter((call) => call.method === 'POST')
      expect(posts.map((call) => call.path)).toContain('/api/me/logout')
    })
  })
})
