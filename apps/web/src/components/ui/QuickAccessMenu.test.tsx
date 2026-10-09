import { fireEvent, render, screen } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@wortschatz/shared'
import { apiSlice } from '../../features/api/apiSlice'
import { settingsReducer } from '../../features/settings/settingsSlice'
import { QuickAccessMenu } from './QuickAccessMenu'

function ShowPath() {
  return <p data-testid="path">{useLocation().pathname}</p>
}

function renderMenu() {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
    preloadedState: { settings: { ...DEFAULT_SETTINGS } },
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

  it('still shows the theme switch and sign out', async () => {
    renderMenu()
    openMenu()
    expect(await screen.findByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument()
    expect(screen.getByText('Theme')).toBeInTheDocument()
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
