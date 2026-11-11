import { fireEvent, render, screen } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { scopeReducer } from '../../features/scope/scopeSlice'
import { settingsReducer } from '../../features/settings/settingsSlice'
import { prefetchPage } from '../../pagePreload'
import { BottomNav } from './BottomNav'

vi.mock('../../pagePreload', () => ({ prefetchPage: vi.fn() }))

function renderNav() {
  const store = configureStore({ reducer: { scope: scopeReducer, settings: settingsReducer } })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/library']}>
        <BottomNav />
      </MemoryRouter>
    </Provider>,
  )
}

describe('BottomNav', () => {
  it('renders every destination', () => {
    renderNav()
    for (const label of ['Library', 'Learn', 'Watch', 'Lab', 'Text Check', 'Categories', 'Import']) {
      expect(screen.getByRole('link', { name: label })).toBeInTheDocument()
    }
  })

  it('warms the page chunk on touch-start, before the tap navigates', () => {
    renderNav()
    fireEvent.touchStart(screen.getByRole('link', { name: 'Watch' }))
    expect(vi.mocked(prefetchPage)).toHaveBeenCalledWith('/watch')
  })

  it('warms the page chunk on keyboard focus', () => {
    renderNav()
    fireEvent.focus(screen.getByRole('link', { name: 'Lab' }))
    expect(vi.mocked(prefetchPage)).toHaveBeenCalledWith('/lab')
  })
})
