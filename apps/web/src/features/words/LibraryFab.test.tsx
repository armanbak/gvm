import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@wortschatz/shared'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { LibraryFab } from './LibraryFab'

function renderFab(props: Partial<Parameters<typeof LibraryFab>[0]> = {}, fabLocked = true) {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    preloadedState: { settings: { ...DEFAULT_SETTINGS, fabLocked } },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  const onAddAi = vi.fn()
  const onSelect = vi.fn()
  render(
    <Provider store={store}>
      <LibraryFab hasWords onAddAi={onAddAi} onSelect={onSelect} {...props} />
    </Provider>,
  )
  return { onAddAi, onSelect }
}

function fabButton(): HTMLElement {
  return screen.getByRole('button', { name: 'Add words or select' })
}

beforeEach(() => {
  localStorage.clear()
})

describe('LibraryFab', () => {
  it('shows a single + button that expands into add and select', () => {
    const { onAddAi, onSelect } = renderFab()
    expect(screen.queryByRole('button', { name: 'Add with AI' })).not.toBeInTheDocument()

    fireEvent.click(fabButton())
    fireEvent.click(screen.getByRole('button', { name: 'Add with AI' }))
    expect(onAddAi).toHaveBeenCalledTimes(1)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('opens select mode from the expanded actions', () => {
    const { onSelect } = renderFab()
    fireEvent.click(fabButton())
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    expect(onSelect).toHaveBeenCalledTimes(1)
  })

  it('dims nothing and closes on a tap outside the menu', async () => {
    renderFab()
    fireEvent.click(fabButton())
    expect(screen.getByRole('button', { name: 'Add with AI' })).toBeInTheDocument()

    // No dimming layer: the only "Close actions" is the + button itself.
    expect(screen.getAllByRole('button', { name: 'Close actions' })).toHaveLength(1)

    fireEvent.pointerDown(document.body)
    // The state flips at once; the exit animation then unmounts the list.
    expect(fabButton()).toHaveAttribute('aria-expanded', 'false')
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Add with AI' })).not.toBeInTheDocument()
    })
  })

  it('hides select when the library is empty', () => {
    renderFab({ hasWords: false })
    fireEvent.click(fabButton())
    expect(screen.getByRole('button', { name: 'Add with AI' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Select' })).not.toBeInTheDocument()
  })

  it('drags to the left edge and remembers the spot when unlocked', () => {
    renderFab({}, false)
    const button = fabButton()
    fireEvent.pointerDown(button, { clientX: 900, clientY: 600, pointerId: 1 })
    fireEvent.pointerMove(button, { clientX: 100, clientY: 500, pointerId: 1 })
    fireEvent.pointerUp(button, { clientX: 100, clientY: 500, pointerId: 1 })

    const stored = JSON.parse(localStorage.getItem('wortschatz.fab.v2') ?? 'null') as {
      side: string
      bottom: number
    } | null
    expect(stored?.side).toBe('left')
    expect(typeof stored?.bottom).toBe('number')
    // A tap-length press still toggles instead of moving.
    expect(screen.queryByRole('button', { name: 'Add with AI' })).not.toBeInTheDocument()
  })

  it('stays bottom-anchored so opening the menu cannot push it down', () => {
    renderFab({}, false)
    const button = fabButton()
    fireEvent.pointerDown(button, { clientX: 900, clientY: 600, pointerId: 1 })
    fireEvent.pointerMove(button, { clientX: 100, clientY: 500, pointerId: 1 })
    fireEvent.pointerUp(button, { clientX: 100, clientY: 500, pointerId: 1 })

    // Bottom-anchored: the action list grows upward, the + stays put.
    const container = button.parentElement
    expect(container?.style.bottom).not.toBe('')
    expect(container?.style.top).toBe('')

    fireEvent.pointerDown(button, { clientX: 100, clientY: 500, pointerId: 2 })
    fireEvent.pointerUp(button, { clientX: 100, clientY: 500, pointerId: 2 })
    fireEvent.click(button)
    expect(screen.getByRole('button', { name: 'Add with AI' })).toBeInTheDocument()
    expect(container?.style.bottom).not.toBe('')
    expect(container?.style.top).toBe('')
  })

  it('stays pinned bottom-right when locked', () => {
    renderFab({}, true)
    const button = fabButton()
    // Locked keeps default touch behaviour so taps and page scroll feel normal.
    expect(button.style.touchAction).not.toBe('none')
    fireEvent.pointerDown(button, { clientX: 900, clientY: 600, pointerId: 1 })
    fireEvent.pointerMove(button, { clientX: 100, clientY: 500, pointerId: 1 })
    fireEvent.pointerUp(button, { clientX: 100, clientY: 500, pointerId: 1 })

    expect(localStorage.getItem('wortschatz.fab.v2')).toBeNull()
  })

  it('claims touch gestures for dragging when unlocked', () => {
    renderFab({}, false)
    // Without this the phone scrolls instead of moving the button.
    expect(fabButton().style.touchAction).toBe('none')
  })

  it('survives a cancelled drag without wedging', () => {
    renderFab({}, false)
    const button = fabButton()
    fireEvent.pointerDown(button, { clientX: 900, clientY: 600, pointerId: 1 })
    fireEvent.pointerMove(button, { clientX: 700, clientY: 550, pointerId: 1 })
    fireEvent.pointerCancel(button, { clientX: 700, clientY: 550, pointerId: 1 })

    // A plain tap afterwards still opens the actions.
    fireEvent.pointerDown(button, { clientX: 700, clientY: 550, pointerId: 2 })
    fireEvent.pointerUp(button, { clientX: 700, clientY: 550, pointerId: 2 })
    fireEvent.click(button)
    expect(screen.getByRole('button', { name: 'Add with AI' })).toBeInTheDocument()
  })
})
