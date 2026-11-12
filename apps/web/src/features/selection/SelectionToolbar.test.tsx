import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
  return render(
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

/** Minimal stand-in for the CSS Custom Highlight API that jsdom lacks. */
const highlightRegistry = new Map<string, { ranges: Range[] }>()

class FakeHighlight {
  ranges: Range[]

  constructor(...ranges: Range[]) {
    this.ranges = ranges
  }
}

beforeEach(() => {
  writeText.mockClear()
  localStorage.clear()
  highlightRegistry.clear()
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  })
  Object.defineProperty(globalThis, 'Highlight', { value: FakeHighlight, configurable: true })
  if (!globalThis.CSS) {
    Object.defineProperty(globalThis, 'CSS', { value: {}, configurable: true })
  }
  Object.defineProperty(globalThis.CSS, 'highlights', {
    value: {
      get: (name: string) => highlightRegistry.get(name),
      set: (name: string, value: { ranges: Range[] }) => highlightRegistry.set(name, value),
      delete: (name: string) => highlightRegistry.delete(name),
    },
    configurable: true,
  })
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard')
  Reflect.deleteProperty(globalThis, 'Highlight')
  if (globalThis.CSS) Reflect.deleteProperty(globalThis.CSS, 'highlights')
  localStorage.clear()
  window.getSelection()?.removeAllRanges()
})

describe('SelectionToolbar', () => {
  it('follows a selection inside a marked block and leaves the rest alone', async () => {
    renderToolbar()
    selectIn(selectable(), 'Der Bahnhof')
    const toolbar = await screen.findByRole('toolbar', { name: 'Selection' })
    expect(within(toolbar).getByRole('button', { name: 'Copy' })).toBeInTheDocument()
    expect(within(toolbar).getByRole('button', { name: 'Highlight' })).toBeInTheDocument()
    expect(within(toolbar).getByRole('button', { name: 'Translate selection' })).toBeInTheDocument()
    // Icons only: the toolbar carries no visible label text.
    expect(toolbar.textContent?.trim()).toBe('')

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

  it('highlights the selection, paints it, and removes it when asked again', async () => {
    renderToolbar()
    selectIn(selectable(), 'Der Bahnhof')
    fireEvent.click(await screen.findByRole('button', { name: 'Highlight' }))

    const stored = JSON.parse(localStorage.getItem('wortschatz.highlights.v1') ?? '[]') as unknown[]
    expect(stored).toHaveLength(1)
    expect(highlightRegistry.get('reader-highlight')?.ranges[0]?.toString()).toBe('Der Bahnhof')

    // Selecting the same words again turns the action into its undo.
    selectIn(selectable(), 'Der Bahnhof')
    fireEvent.click(await screen.findByRole('button', { name: 'Remove highlight' }))

    expect(JSON.parse(localStorage.getItem('wortschatz.highlights.v1') ?? '[]')).toHaveLength(0)
    expect(highlightRegistry.get('reader-highlight')).toBeUndefined()
  })

  it('repaints saved highlights after the page mounts again', async () => {
    const first = renderToolbar()
    selectIn(selectable(), 'Der Bahnhof')
    fireEvent.click(await screen.findByRole('button', { name: 'Highlight' }))
    first.unmount()
    highlightRegistry.clear()

    renderToolbar()
    await waitFor(() =>
      expect(highlightRegistry.get('reader-highlight')?.ranges[0]?.toString()).toBe('Der Bahnhof'),
    )
  })

  it('opens the AI dialog with the selection already in it', async () => {
    renderToolbar()
    selectIn(selectable(), 'Der Bahnhof')
    fireEvent.click(await screen.findByRole('button', { name: 'Save with AI' }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Explain the selection' })).toBeInTheDocument()
    expect(screen.getByLabelText('Selected text')).toHaveValue('Der Bahnhof')
    expect(screen.getByLabelText('Model')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Generate' })).toBeEnabled()
  })

  it('translates the selection in place', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ persian: 'ایستگاه', persianNote: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    renderToolbar()
    selectIn(selectable(), 'Der Bahnhof')
    fireEvent.click(await screen.findByRole('button', { name: 'Translate selection' }))

    expect(await screen.findByText('ایستگاه')).toBeInTheDocument()
    const request = fetchSpy.mock.calls[0]?.[0] as Request
    const body = JSON.parse(await request.clone().text()) as {
      task?: string
      selection?: string
    }
    expect(body.task).toBe('persian_only')
    expect(body.selection).toBe('Der Bahnhof')
    fetchSpy.mockRestore()
  })
})
