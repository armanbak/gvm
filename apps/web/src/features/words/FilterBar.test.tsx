import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FilterBar } from './FilterBar'

function renderBar(onSearch = vi.fn()) {
  render(
    <FilterBar
      q="tisch"
      sort="newest"
      activeFilters={0}
      onSearch={onSearch}
      onSort={vi.fn()}
      onOpenFilters={vi.fn()}
    />,
  )
  return onSearch
}

describe('FilterBar', () => {
  it('offers exactly one way to clear the query', () => {
    renderBar()
    expect(screen.getAllByRole('button', { name: 'Clear search' })).toHaveLength(1)
    // The native WebKit cancel button is off; this is the only one.
    expect(screen.queryByRole('searchbox')).toBeNull()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'tisch neu' } })
    expect(screen.getAllByRole('button', { name: 'Clear search' })).toHaveLength(1)
  })

  it('clears the query and keeps typing in reach', async () => {
    const onSearch = renderBar()
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))

    const input = screen.getByRole('textbox') as HTMLInputElement
    expect(input.value).toBe('')
    await waitFor(() => expect(onSearch).toHaveBeenCalledWith(''))
  })

  it('collapses on Escape like the field it is', () => {
    renderBar()
    const input = screen.getByRole('textbox')
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(input).toHaveValue('')
  })
})
