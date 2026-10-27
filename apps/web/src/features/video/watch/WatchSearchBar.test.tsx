import { useState } from 'react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiSlice } from '../../api/apiSlice'
import { WatchSearchBar } from './WatchSearchBar'

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.toString()
  return input.url
}

function Harness({ onSubmit }: { onSubmit: (value: string) => void }) {
  const [value, setValue] = useState('')
  return <WatchSearchBar value={value} onChange={setValue} onSubmit={onSubmit} />
}

function renderBar(onSubmit: (value: string) => void) {
  const store = configureStore({
    reducer: { api: apiSlice.reducer },
    middleware: (getDefault) => getDefault().concat(apiSlice.middleware),
  })
  return render(
    <Provider store={store}>
      <Harness onSubmit={onSubmit} />
    </Provider>,
  )
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

describe('WatchSearchBar', () => {
  it('fetches suggestions while typing and submits the clicked one', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ suggestions: ['kurz gesagt', 'kurzgesagt deutsch'] }),
    )
    const onSubmit = vi.fn()
    renderBar(onSubmit)

    const input = screen.getByLabelText('Search YouTube')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'kurz' } })

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /kurz gesagt/i })).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('option', { name: /kurz gesagt/i }))

    expect(onSubmit).toHaveBeenCalledWith('kurz gesagt')
    expect(
      fetchMock.mock.calls.some(([url]) => requestUrl(url).includes('/youtube/suggest?q=kurz')),
    ).toBe(true)
  })

  it('moves through suggestions with the keyboard and submits on Enter', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ suggestions: ['tagesschau', 'tagesschau heute'] }))
    const onSubmit = vi.fn()
    renderBar(onSubmit)

    const input = screen.getByLabelText('Search YouTube')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'tage' } })
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'tagesschau' })).toBeInTheDocument()
    })

    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(onSubmit).toHaveBeenCalledWith('tagesschau')
  })
})
