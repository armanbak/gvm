import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { NavProgress } from './NavProgress'

describe('NavProgress', () => {
  it('renders nothing when no transition is pending', () => {
    const { container } = render(<NavProgress active={false} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows an indeterminate progress bar while the next page loads', () => {
    render(<NavProgress active />)
    expect(screen.getByRole('progressbar', { name: 'Loading page' })).toBeInTheDocument()
  })
})
