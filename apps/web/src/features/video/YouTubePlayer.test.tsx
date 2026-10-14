import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { YouTubePlayer } from './YouTubePlayer'

function installYtMock(current: { value: number }, events: { onStateChange?: (event: { data: number }) => void } = {}) {
  const seekTo = vi.fn((seconds: number) => {
    current.value = seconds
  })
  const pauseVideo = vi.fn()
  const playVideo = vi.fn()
  const instances: unknown[] = []
  const PlayerMock = vi.fn(function (
    this: unknown,
    _element: HTMLIFrameElement,
    options: { events?: typeof events },
  ) {
    instances.push(this)
    if (options.events?.onStateChange) events.onStateChange = options.events.onStateChange
    return {
      getCurrentTime: () => current.value,
      seekTo,
      loadVideoById: vi.fn(),
      pauseVideo,
      playVideo,
      destroy: vi.fn(),
    }
  })
  Object.defineProperty(window, 'YT', {
    value: {
      Player: PlayerMock,
      PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0 },
    },
    configurable: true,
    writable: true,
  })
  return { seekTo, pauseVideo, playVideo, PlayerMock }
}

afterEach(() => {
  delete window.YT
  vi.useRealTimers()
})

describe('YouTubePlayer', () => {
  it('shows a facade before loading the player', () => {
    render(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} />)

    expect(screen.getByRole('button', { name: 'Load the YouTube player' })).toBeInTheDocument()
    expect(screen.queryByTitle('YouTube video')).toBeNull()
  })

  it('loads an API-enabled nocookie frame with a referrer policy on tap', async () => {
    const current = { value: 0 }
    installYtMock(current)
    const onTime = vi.fn()
    render(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} onTime={onTime} />)

    fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))

    const frame = await screen.findByTitle('YouTube video')
    expect(frame).toHaveAttribute('src', expect.stringContaining('enablejsapi=1'))
    expect(frame).toHaveAttribute('src', expect.stringContaining('youtube-nocookie.com/embed/dQw4w9WgXcQ'))
    expect(frame).toHaveAttribute('referrerpolicy', 'strict-origin-when-cross-origin')
    // Facade tap resets the page clock immediately.
    expect(onTime).toHaveBeenCalledWith(0)
  })

  it('seeks through the player API without reloading the frame', async () => {
    const current = { value: 0 }
    const { seekTo } = installYtMock(current)
    const onTime = vi.fn()
    const { rerender } = render(
      <YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} onTime={onTime} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
    const frame = await screen.findByTitle('YouTube video')
    const srcBefore = frame.getAttribute('src')

    rerender(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={{ time: 75.4, nonce: 1 }} onTime={onTime} />)

    await waitFor(() => expect(seekTo).toHaveBeenCalledWith(75.4, true))
    expect(screen.getByTitle('YouTube video').getAttribute('src')).toBe(srcBefore)
    expect(onTime).toHaveBeenCalledWith(75.4)
  })

  it('reports the real player position on a poll', async () => {
    vi.useFakeTimers()
    const current = { value: 31.2 }
    installYtMock(current)
    const onTime = vi.fn()
    render(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} onTime={onTime} />)

    fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    onTime.mockClear()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300)
    })
    expect(onTime).toHaveBeenCalledWith(31.2)
  })

  it('shows a placeholder when the thumbnail is blocked', () => {
    const { container } = render(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} />)

    const img = container.querySelector('img')
    expect(img).not.toBeNull()
    fireEvent.error(img!)
    expect(screen.getByText('YouTube thumbnail blocked')).toBeInTheDocument()
  })

  it('pauses while a bubble is open and resumes on close', async () => {
    const current = { value: 0 }
    const events: { onStateChange?: (event: { data: number }) => void } = {}
    const { pauseVideo, playVideo } = installYtMock(current, events)
    const { rerender } = render(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} paused={false} />)

    fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
    await screen.findByTitle('YouTube video')
    // The frame reports playback starting.
    await act(async () => {
      events.onStateChange?.({ data: 1 })
    })

    rerender(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} paused />)
    await waitFor(() => expect(pauseVideo).toHaveBeenCalled())

    rerender(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} paused={false} />)
    await waitFor(() => expect(playVideo).toHaveBeenCalled())
  })

  it('stays paused on close when it was already paused', async () => {
    const current = { value: 0 }
    const events: { onStateChange?: (event: { data: number }) => void } = {}
    const { pauseVideo, playVideo } = installYtMock(current, events)
    const { rerender } = render(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} paused={false} />)

    fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
    await screen.findByTitle('YouTube video')

    rerender(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} paused />)
    expect(pauseVideo).not.toHaveBeenCalled()

    rerender(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} paused={false} />)
    expect(playVideo).not.toHaveBeenCalled()
  })
})
