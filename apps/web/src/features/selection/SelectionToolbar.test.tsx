import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiSlice } from '../api/apiSlice'
import { settingsReducer } from '../settings/settingsSlice'
import { SelectionToolbar } from './SelectionToolbar'

function renderToolbar(initialEntries = ['/library']) {
  const store = configureStore({
    reducer: { settings: settingsReducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false }).concat(apiSlice.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={initialEntries}>
        <SelectionToolbar />
        <div data-selectable>Der Bahnhof ist nah.</div>
        <div>Text ohne Marker.</div>
      </MemoryRouter>
    </Provider>,
  )
}

/** Highlights `text` in `container` and tells the app, as a browser would. */
function selectIn(container: HTMLElement, text: string): void {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
  let hit: Text | null = null
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const candidate = node as Text
    if (candidate.data.includes(text)) {
      hit = candidate
      break
    }
  }
  if (!hit) throw new Error('no text node in the container')

  const at = hit.data.indexOf(text)
  if (at < 0) throw new Error(`"${text}" is not in the container`)
  const range = document.createRange()
  range.setStart(hit, at)
  range.setEnd(hit, at + text.length)

  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
  document.dispatchEvent(new Event('selectionchange'))
}

function selectable(): HTMLElement {
  const node = document.querySelector('[data-selectable]')
  if (!node) throw new Error('nothing is selectable')
  return node as HTMLElement
}

function plain(): HTMLElement {
  const node = document.querySelector('[data-selectable]')?.nextElementSibling
  if (!node) throw new Error('no plain block')
  return node as HTMLElement
}

const writeText = vi.fn().mockResolvedValue(undefined)

beforeEach(() => {
  writeText.mockClear()
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  })
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard')
  window.getSelection()?.removeAllRanges()
})

describe('SelectionToolbar', () => {
  it('follows a selection inside a marked block and leaves the rest alone', async () => {
    renderToolbar()
    selectIn(selectable(), 'Der Bahnhof')
    const toolbar = await screen.findByRole('toolbar', { name: 'Selection' })
    expect(toolbar).toHaveTextContent('Copy')
    expect(toolbar).toHaveTextContent('Generate meaning')

    selectIn(plain(), 'Text ohne Marker')
    await waitFor(() => expect(screen.queryByRole('toolbar')).toBeNull(), { timeout: 600 })
  })

  it('ignores a selection that runs past the marked block', async () => {
    renderToolbar()
    const range = document.createRange()
    range.selectNodeContents(document.body)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
    await waitFor(() => expect(screen.queryByRole('toolbar')).toBeNull(), { timeout: 600 })
  })

  it('copies the selection and says so', async () => {
    renderToolbar()
    selectIn(selectable(), 'Der Bahnhof')
    fireEvent.click(await screen.findByRole('button', { name: 'Copy' }))

    expect(writeText).toHaveBeenCalledWith('Der Bahnhof')
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument(), {
      timeout: 3_000,
    })
  })

  it('opens the AI dialog with the selection already in it', async () => {
    renderToolbar()
    selectIn(selectable(), 'Der Bahnhof')
    fireEvent.click(await screen.findByRole('button', { name: 'Generate meaning' }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Explain the selection' })).toBeInTheDocument()
    expect(screen.getByLabelText('Selected text')).toHaveValue('Der Bahnhof')
    expect(screen.getByLabelText('Model')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Generate' })).toBeEnabled()
  })
})
