import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UploadPlayer } from './UploadPlayer'

describe('UploadPlayer', () => {
  const playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play')
  const pauseSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'pause')

  beforeEach(() => {
    playSpy.mockReset()
    playSpy.mockImplementation(() => Promise.resolve())
    pauseSpy.mockReset()
    pauseSpy.mockImplementation(() => {})
  })

  function renderPlayer(
    toggleSignal: { nonce: number } | null = null,
    onError = vi.fn(),
    autoPlay = false,
  ) {
    render(
      <UploadPlayer
        src="blob:mock-video"
        onTime={vi.fn()}
        seekSignal={null}
        toggleSignal={toggleSignal}
        onError={onError}
        autoPlay={autoPlay}
      />,
    )
    return document.querySelector('video') as HTMLVideoElement
  }

  it('renders without the browser default controls', () => {
    const video = renderPlayer()
    expect(video).not.toHaveAttribute('controls')
  })

  it('plays on the toggle signal while paused', () => {
    const video = renderPlayer()
    fireEvent.click(video)
    expect(playSpy).toHaveBeenCalledTimes(1)
    expect(pauseSpy).not.toHaveBeenCalled()
  })

  it('pauses on the toggle signal while playing', () => {
    const video = renderPlayer()
    Object.defineProperty(video, 'paused', { get: () => false, configurable: true })
    fireEvent.click(video)
    expect(pauseSpy).toHaveBeenCalledTimes(1)
    expect(playSpy).not.toHaveBeenCalled()
  })

  it('reports a load/decode failure once per source', () => {
    const onError = vi.fn()
    const video = renderPlayer(null, onError)
    fireEvent.error(video)
    fireEvent.error(video)
    expect(onError).toHaveBeenCalledTimes(1)
    // …and explains itself on the picture, not only in a page banner.
    expect(screen.getByText("This file couldn't be played.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()
  })

  it('shows a center Play button while paused and hides it once playing', () => {
    const video = renderPlayer()
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(playSpy).toHaveBeenCalledTimes(1)
    fireEvent.play(video)
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()
  })

  it('attempts playback when metadata lands if autoPlay is set', () => {
    const video = renderPlayer(null, vi.fn(), true)
    fireEvent.loadedMetadata(video)
    expect(playSpy).toHaveBeenCalledTimes(1)
  })

  it('applies volume and mute to the element', () => {
    render(
      <UploadPlayer
        src="blob:mock-video"
        onTime={vi.fn()}
        seekSignal={null}
        volume={0.3}
        muted
      />,
    )
    const video = document.querySelector('video') as HTMLVideoElement
    expect(video.volume).toBeCloseTo(0.3)
    expect(video.muted).toBe(true)
  })

  it('registers a direct toggle for synchronous control-strip clicks', () => {
    const onToggleReady = vi.fn()
    render(
      <UploadPlayer
        src="blob:mock-video"
        onTime={vi.fn()}
        seekSignal={null}
        onToggleReady={onToggleReady}
      />,
    )
    const toggle = onToggleReady.mock.calls.at(-1)?.[0] as (() => void) | undefined
    expect(typeof toggle).toBe('function')
    toggle?.()
    expect(playSpy).toHaveBeenCalledTimes(1)
  })
})
