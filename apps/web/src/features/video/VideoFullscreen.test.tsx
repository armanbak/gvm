import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { VideoFullscreen } from './VideoFullscreen'

describe('VideoFullscreen', () => {
  it('requests native fullscreen on the screen wrapper, not the dialog', () => {
    render(
      <VideoFullscreen>
        {(state) => <button onClick={state.toggle}>Fullscreen</button>}
      </VideoFullscreen>,
    )

    const screenElement = document.querySelector('.video-screen') as HTMLDivElement
    const request = vi.fn(() => Promise.resolve())
    Object.defineProperty(screenElement, 'requestFullscreen', {
      value: request,
      configurable: true,
    })

    fireEvent.click(screen.getByRole('button', { name: 'Fullscreen' }))

    // Browsers reject `requestFullscreen()` on a <dialog> itself.
    expect(request).toHaveBeenCalledTimes(1)
    expect(document.querySelector('dialog')).not.toHaveClass('video-pseudo-fullscreen')
  })

  it('falls back to the top-layer dialog when native fullscreen is refused', async () => {
    render(
      <VideoFullscreen>
        {(state) => <button onClick={state.toggle}>Fullscreen</button>}
      </VideoFullscreen>,
    )

    const screenElement = document.querySelector('.video-screen') as HTMLDivElement
    Object.defineProperty(screenElement, 'requestFullscreen', {
      value: vi.fn(() => Promise.reject(new TypeError('Dialog elements are invalid'))),
      configurable: true,
    })

    fireEvent.click(screen.getByRole('button', { name: 'Fullscreen' }))

    await waitFor(() => {
      expect(document.querySelector('dialog')).toHaveClass('video-pseudo-fullscreen')
    })
    expect(screenElement).toHaveClass('video-fullscreen')
  })
})
