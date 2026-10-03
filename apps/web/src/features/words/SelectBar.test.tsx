import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Category, Section } from '@wortschatz/shared'
import { SelectBar } from './SelectBar'

const categories: Category[] = [
  {
    id: 'c1',
    name: 'Alltag',
    color: 'teal',
    sortOrder: 0,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
]
const sections: Section[] = [
  {
    id: 's1',
    categoryId: 'c1',
    name: 'Essen',
    sortOrder: 0,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
  {
    id: 's2',
    categoryId: 'c1',
    name: 'Wohnung',
    sortOrder: 1,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
]

function setup(props: Partial<Parameters<typeof SelectBar>[0]> = {}) {
  const handlers = {
    onRun: vi.fn(),
    onMove: vi.fn(),
    onCopy: vi.fn(),
    onSmartDelete: vi.fn(),
    onDelete: vi.fn(),
    onSelectAll: vi.fn(),
    onClear: vi.fn(),
  }
  render(
    <SelectBar
      count={2}
      total={5}
      allSelected={false}
      busy={false}
      status={null}
      categories={categories}
      sections={sections}
      {...handlers}
      {...props}
    />,
  )
  return handlers
}

describe('SelectBar', () => {
  it('offers Unstar, Learning, Copy and Delete in All words — but no Move, Star, Known or Export', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Unstar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Learning' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Move' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Star' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Known' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Export selected' })).toBeNull()
  })

  it('offers Move only inside a section', () => {
    setup({ currentSectionId: 's1' })
    expect(screen.getByRole('button', { name: 'Move' })).toBeInTheDocument()
  })

  it('offers Move inside a category too', () => {
    setup({ currentCategoryId: 'c1' })
    expect(screen.getByRole('button', { name: 'Move' })).toBeInTheDocument()
  })

  it('runs the flag actions straight away', () => {
    const handlers = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Unstar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Learning' }))
    expect(handlers.onRun).toHaveBeenNthCalledWith(1, 'unmarkImportant')
    expect(handlers.onRun).toHaveBeenNthCalledWith(2, 'markUnknown')
  })

  it('shows Smart delete only inside a section or a category', () => {
    setup()
    expect(screen.queryByRole('button', { name: 'Smart delete' })).toBeNull()
  })

  it('shows Smart delete with category wording inside a category', () => {
    setup({ currentCategoryId: 'c1' })
    expect(screen.getByRole('button', { name: 'Smart delete' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Smart delete' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent(/outside this category/)
  })

  it('copies to several sections at once, disabling lived-in ones', () => {
    const handlers = setup({ currentSectionId: 's1', disabledSectionIds: ['s1'] })
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    const picker = screen.getByRole('dialog')
    expect(within(picker).getByText('Copy to sections')).toBeInTheDocument()
    const current = within(picker).getByRole('button', { name: 'Essen (Already here)' })
    expect(current).toBeDisabled()
    expect(within(picker).getByRole('button', { name: 'Copy' })).toBeDisabled()
    const toggle = within(picker).getByRole('button', { name: 'Wohnung' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(toggle)
    expect(within(picker).getByRole('button', { name: 'Wohnung' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    const confirm = within(picker).getByRole('button', { name: 'Copy (1)' })
    expect(confirm).toBeEnabled()
    fireEvent.click(confirm)
    expect(handlers.onCopy).toHaveBeenCalledWith(['s2'])
    expect(handlers.onMove).not.toHaveBeenCalled()
  })

  it('disables lived-in sections in the move picker too', () => {
    const handlers = setup({ currentSectionId: 's1', disabledSectionIds: ['s1'] })
    fireEvent.click(screen.getByRole('button', { name: 'Move' }))
    const picker = screen.getByRole('dialog')
    expect(within(picker).getByRole('button', { name: 'Essen (Already here)' })).toBeDisabled()
    fireEvent.click(within(picker).getByRole('button', { name: 'Wohnung' }))
    expect(handlers.onMove).toHaveBeenCalledWith('s2')
  })

  it('toggles between All and None from the parent state', () => {
    const handlers = setup({ count: 5, total: 5, allSelected: true })
    expect(screen.getByRole('button', { name: 'None' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'None' }))
    expect(handlers.onSelectAll).toHaveBeenCalledTimes(1)
  })

  it('disables All while the remaining pages load', () => {
    setup({ selectingAll: true })
    const all = screen.getByRole('button', { name: 'Selecting…' })
    expect(all).toBeDisabled()
  })

  it('confirms Smart delete before running it', () => {
    const handlers = setup({ currentSectionId: 's1' })
    fireEvent.click(screen.getByRole('button', { name: 'Smart delete' }))
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent(/only removed from this section/)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Smart delete' }))
    expect(handlers.onSmartDelete).toHaveBeenCalledTimes(1)
    expect(handlers.onDelete).not.toHaveBeenCalled()
  })
})
