import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { YouTubePlayer } from './YouTubePlayer'

describe('YouTubePlayer', () => {
  it('shows a facade before loading the player', () => {
    render(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} />)

    expect(screen.getByRole('button', { name: 'Load the YouTube player' })).toBeInTheDocument()
    expect(screen.queryByTitle('YouTube video')).toBeNull()
  })

  it('loads a plain nocookie frame on tap, with no API involved', () => {    const { container } = render(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} />)

    fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
    const frame = screen.getByTitle('YouTube video')
    expect(frame).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&cc_load_policy=0&playsinline=1',
    )
    expect(container.querySelector('script')).toBeNull()
    expect('YT' in window).toBe(false)
  })

  it('seeks by reloading the frame at the tapped time', () => {
    const { rerender } = render(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} />)

    fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
    rerender(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={{ time: 75.4, nonce: 1 }} />)
    expect(screen.getByTitle('YouTube video')).toHaveAttribute(
      'src',
      expect.stringContaining('&start=75'),
    )
  })

  it('shows a placeholder when the thumbnail is blocked', () => {
    const { container } = render(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} />)

    const img = container.querySelector('img')
    expect(img).not.toBeNull()
    fireEvent.error(img!)
    expect(screen.getByText('YouTube thumbnail blocked')).toBeInTheDocument()
  })
  it('reports facade taps so the page can anchor its clock', () => {
    const onStart = vi.fn()
    render(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} onStart={onStart} />)

    fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
    expect(onStart).toHaveBeenCalledTimes(1)
  })
})