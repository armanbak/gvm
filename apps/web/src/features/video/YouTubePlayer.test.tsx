import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { YouTubePlayer } from './YouTubePlayer'

function installYtMock(
  current: { value: number },
  events: {
    onStateChange?: (event: { data: number }) => void
    onReady?: () => void
    onPlaybackRateChange?: (event: { data: number }) => void
    onPlaybackQualityChange?: (event: { data: string }) => void
  } = {},
) {
  const seekTo = vi.fn((seconds: number) => {
    current.value = seconds
  })
  const pauseVideo = vi.fn()
  const playVideo = vi.fn()
  const setPlaybackRate = vi.fn()
  const getPlaybackRate = vi.fn(() => 1)
  const setPlaybackQuality = vi.fn()
  const setVolume = vi.fn()
  const getVolume = vi.fn(() => 100)
  const mute = vi.fn()
  const unMute = vi.fn()
  const isMuted = vi.fn(() => false)
  const getAvailableQualityLevels = vi.fn(() => ['hd1080', 'hd720'])
  const unloadModule = vi.fn()
  const setOption = vi.fn()
  const loadVideoById = vi.fn()
  const destroy = vi.fn()
  const instances: unknown[] = []
  const PlayerMock = vi.fn(function (
    this: unknown,
    _element: HTMLIFrameElement,
    options: { events?: typeof events },
  ) {
    instances.push(this)
    if (options.events?.onStateChange) events.onStateChange = options.events.onStateChange
    if (options.events?.onReady) events.onReady = options.events.onReady
    if (options.events?.onPlaybackRateChange)
      events.onPlaybackRateChange = options.events.onPlaybackRateChange
    if (options.events?.onPlaybackQualityChange)
      events.onPlaybackQualityChange = options.events.onPlaybackQualityChange
    return {
      getCurrentTime: () => current.value,
      getDuration: () => 312,
      seekTo,
      loadVideoById,
      pauseVideo,
      playVideo,
      setPlaybackRate,
      getPlaybackRate,
      setPlaybackQuality,
      setVolume,
      getVolume,
      mute,
      unMute,
      isMuted,
      getAvailableQualityLevels,
      unloadModule,
      setOption,
      destroy,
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
  return {
    seekTo,
    pauseVideo,
    playVideo,
    PlayerMock,
    setPlaybackRate,
    setPlaybackQuality,
    setVolume,
    getVolume,
    mute,
    unMute,
    isMuted,
    getAvailableQualityLevels,
    unloadModule,
    setOption,
    loadVideoById,
    destroy,
  }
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
    expect(frame).toHaveAttribute('src', expect.stringContaining('controls=0'))
    expect(frame).toHaveAttribute(
      'src',
      expect.stringContaining('youtube-nocookie.com/embed/dQw4w9WgXcQ'),
    )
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

    rerender(
      <YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={{ time: 75.4, nonce: 1 }} onTime={onTime} />,
    )

    await waitFor(() => expect(seekTo).toHaveBeenCalledWith(75.4, true))
    expect(screen.getByTitle('YouTube video').getAttribute('src')).toBe(srcBefore)
    expect(onTime).toHaveBeenCalledWith(75.4)
  })

  it('keeps the frame mounted and loads the next video through the API', async () => {
    const current = { value: 0 }
    const { loadVideoById, destroy } = installYtMock(current)
    const { rerender } = render(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} />)

    fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
    const frame = await screen.findByTitle('YouTube video')

    // Switching videos must not destroy the iframe: destroy() removes it from
    // the DOM, leaving the rebuilt player attached to nothing until a reload.
    rerender(<YouTubePlayer videoId="aaaaaaaaaaa" seekSignal={null} />)

    await waitFor(() => expect(loadVideoById).toHaveBeenCalledWith('aaaaaaaaaaa'))
    expect(destroy).not.toHaveBeenCalled()
    expect(screen.getByTitle('YouTube video')).toBe(frame)
    expect(frame).toHaveAttribute('src', expect.stringContaining('dQw4w9WgXcQ'))
  })

  it('reports the real player position and duration on a poll', async () => {
    vi.useFakeTimers()
    const current = { value: 31.2 }
    installYtMock(current)
    const onTime = vi.fn()
    const onDurationChange = vi.fn()
    render(
      <YouTubePlayer
        videoId="dQw4w9WgXcQ"
        seekSignal={null}
        onTime={onTime}
        onDurationChange={onDurationChange}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    onTime.mockClear()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300)
    })
    expect(onTime).toHaveBeenCalledWith(31.2)
    expect(onDurationChange).toHaveBeenCalledWith(312)
  })

  it('shows a placeholder when the thumbnail is blocked', () => {
    const { container } = render(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} />)

    const img = container.querySelector('img')
    expect(img).not.toBeNull()
    fireEvent.error(img!)
    expect(screen.getByText('YouTube thumbnail blocked')).toBeInTheDocument()
  })

  it('keeps native controls, captions and fullscreen off, and applies speed and quality', async () => {
    const current = { value: 0 }
    const events: Parameters<typeof installYtMock>[1] = {}
    const mock = installYtMock(current, events)
    const onQualitiesChange = vi.fn()
    const onQualityChange = vi.fn()
    const { rerender } = render(
      <YouTubePlayer
        videoId="dQw4w9WgXcQ"
        seekSignal={null}
        playbackRate={1.5}
        quality="hd720"
        onQualitiesChange={onQualitiesChange}
        onQualityChange={onQualityChange}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
    const frame = await screen.findByTitle('YouTube video')
    expect(frame).toHaveAttribute(
      'src',
      expect.stringMatching(
        /cc_load_policy=0.*controls=0.*fs=0|fs=0.*controls=0.*cc_load_policy=0/,
      ),
    )
    // The app owns controls and fullscreen so its subtitle overlay stays in the
    // same DOM; controls=0 also removes YouTube's volume/settings/captions.
    expect(frame.hasAttribute('allowfullscreen')).toBe(false)

    await act(async () => {
      events.onReady?.()
    })
    expect(mock.unloadModule).toHaveBeenCalledWith('captions')
    expect(mock.setOption).toHaveBeenCalledWith('captions', 'track', {})
    expect(mock.setPlaybackRate).toHaveBeenCalledWith(1.5)
    expect(mock.setPlaybackQuality).toHaveBeenCalledWith('hd720')
    expect(onQualitiesChange).toHaveBeenCalledWith(['hd1080', 'hd720'])
    // The facade tap is the play gesture; no second click is needed.
    expect(mock.playVideo).toHaveBeenCalled()

    await act(async () => {
      events.onPlaybackQualityChange?.({ data: 'hd1080' })
    })
    expect(onQualityChange).toHaveBeenCalledWith('hd1080')

    rerender(
      <YouTubePlayer
        videoId="dQw4w9WgXcQ"
        seekSignal={null}
        playbackRate={1.5}
        quality="auto"
        onQualitiesChange={onQualitiesChange}
        onQualityChange={onQualityChange}
      />,
    )
    await waitFor(() => expect(mock.setPlaybackQuality).toHaveBeenCalledWith('default'))
  })

  it('toggles playback when the app control sends a signal', async () => {
    const current = { value: 0 }
    const events: { onStateChange?: (event: { data: number }) => void } = {}
    const { playVideo, pauseVideo } = installYtMock(current, events)
    const { rerender } = render(
      <YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} toggleSignal={null} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
    await screen.findByTitle('YouTube video')
    playVideo.mockClear()

    rerender(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} toggleSignal={{ nonce: 1 }} />)
    await waitFor(() => expect(playVideo).toHaveBeenCalledTimes(1))

    await act(async () => {
      events.onStateChange?.({ data: 1 })
    })
    rerender(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} toggleSignal={{ nonce: 2 }} />)
    await waitFor(() => expect(pauseVideo).toHaveBeenCalledTimes(1))
  })

  it('applies volume and mute changes for keyboard control', async () => {
    const current = { value: 0 }
    const { setVolume, mute } = installYtMock(current)
    const { rerender } = render(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} />)

    fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
    await screen.findByTitle('YouTube video')

    rerender(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} volume={0.4} muted />)
    await waitFor(() => expect(setVolume).toHaveBeenCalledWith(40))
    await waitFor(() => expect(mute).toHaveBeenCalled())

    rerender(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} volume={0.9} />)
    await waitFor(() => expect(setVolume).toHaveBeenCalledWith(90))
  })

  it('pauses while a bubble is open and resumes on close', async () => {
    const current = { value: 0 }
    const events: { onStateChange?: (event: { data: number }) => void } = {}
    const { pauseVideo, playVideo } = installYtMock(current, events)
    const { rerender } = render(
      <YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} paused={false} />,
    )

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
    const { rerender } = render(
      <YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} paused={false} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
    await screen.findByTitle('YouTube video')

    rerender(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} paused />)
    expect(pauseVideo).not.toHaveBeenCalled()

    rerender(<YouTubePlayer videoId="dQw4w9WgXcQ" seekSignal={null} paused={false} />)
    expect(playVideo).not.toHaveBeenCalled()
  })
})
