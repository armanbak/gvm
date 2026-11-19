import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@wortschatz/shared'
import { apiSlice } from '../../features/api/apiSlice'
import { scopeReducer } from '../../features/scope/scopeSlice'
import { settingsReducer } from '../../features/settings/settingsSlice'
import { jsonResponse } from '../../test/words'
import { QuickAccessMenu } from './QuickAccessMenu'

function ShowPath() {
  return <p data-testid="path">{useLocation().pathname}</p>
}

function renderMenu(settings: Partial<typeof DEFAULT_SETTINGS> = {}) {
  const store = configureStore({
    reducer: {
      settings: settingsReducer,
      scope: scopeReducer,
      [apiSlice.reducerPath]: apiSlice.reducer,
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
    preloadedState: { settings: { ...DEFAULT_SETTINGS, ...settings } },
  })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/lab']}>
        <QuickAccessMenu />
        <Routes>
          <Route path="*" element={<ShowPath />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response('{}', { status: 200 }))),
  )
})

describe('QuickAccessMenu', () => {
  it('offers Settings and navigates there', async () => {
    renderMenu()
    openMenu()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Settings' }))
    expect(screen.getByTestId('path')).toHaveTextContent('/settings')
  })

  it('keeps the page scrollbar while the menu is open', async () => {
    renderMenu()
    openMenu()
    expect(await screen.findByRole('menuitem', { name: 'Settings' })).toBeInTheDocument()
    // Radix's modal menu locks the document through react-remove-scroll, which
    // hides the page scrollbar; the menu must stay non-modal instead.
    expect(document.body).not.toHaveAttribute('data-scroll-locked')
    expect(document.body.style.overflow).not.toBe('hidden')
  })

  it('still shows the theme switch and sign out', async () => {
    renderMenu()
    openMenu()
    expect(await screen.findByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument()
    expect(screen.getByText('Theme')).toBeInTheDocument()
  })

  it('switches to another profile from the gear menu', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string | URL | Request) => {
        const url = input instanceof Request ? input.url : String(input)
        if (url.includes('/users/u2/login'))
          return Promise.resolve(
            jsonResponse({ user: { id: 'u2', name: 'Lena', settings: DEFAULT_SETTINGS } }),
          )
        if (url.includes('/users'))
          return Promise.resolve(
            jsonResponse({
              users: [
                { id: 'u1', name: 'Arman', settings: DEFAULT_SETTINGS },
                { id: 'u2', name: 'Lena', settings: DEFAULT_SETTINGS },
              ],
            }),
          )
        if (url.includes('/me'))
          return Promise.resolve(
            jsonResponse({ user: { id: 'u1', name: 'Arman', settings: DEFAULT_SETTINGS } }),
          )
        return Promise.resolve(jsonResponse({}))
      }),
    )

    renderMenu()
    openMenu()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Switch to Lena' }))
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/library'))
  })

  it('hides profile switching when the setting is off', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string | URL | Request) => {
        const url = input instanceof Request ? input.url : String(input)
        if (url.includes('/users'))
          return Promise.resolve(
            jsonResponse({
              users: [
                { id: 'u1', name: 'Arman', settings: DEFAULT_SETTINGS },
                { id: 'u2', name: 'Lena', settings: DEFAULT_SETTINGS },
              ],
            }),
          )
        if (url.includes('/me'))
          return Promise.resolve(
            jsonResponse({ user: { id: 'u1', name: 'Arman', settings: DEFAULT_SETTINGS } }),
          )
        return Promise.resolve(jsonResponse({}))
      }),
    )

    renderMenu({ showQuickAccounts: false })
    openMenu()
    expect(await screen.findByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument()
    expect(screen.queryByText(/Switch to/)).not.toBeInTheDocument()
  })
})

/**
 * Radix opens the menu on pointer/mouse-down, not on click, so all three
 * have to be sent for a programmatic press to look like a real one.
 */
function openMenu(): void {
  const trigger = screen.getByRole('button', { name: 'Quick settings' })
  fireEvent.pointerDown(trigger)
  fireEvent.mouseDown(trigger)
  fireEvent.click(trigger)
}
