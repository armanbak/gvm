import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { YouTubePlayer } from './YouTubePlayer'

interface CapturedOptions {
  videoId: string
  events?: { onReady?: () => void; onError?: () => void }
}

let captured: CapturedOptions | null = null
let failTime = false

function stubYouTubeApi() {
  captured = null
  window.YT = {
    Player: class {
      constructor(
        _elementId: string,
        options: CapturedOptions,
      ) {
        captured = options
      }
      getCurrentTime() {
        if (failTime) throw new Error('dead frame')
        return 0
      }
      seekTo() {}
      destroy() {}
    },
  } as unknown as Window['YT']
}

afterEach(() => {
  delete window.YT
  failTime = false
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('YouTubePlayer', () => {
  it('shows a facade before loading the player', () => {
    stubYouTubeApi()
    render(<YouTubePlayer videoId="dQw4w9WgXcQ" onTime={() => {}} seekSignal={null} />)

    expect(screen.getByRole('button', { name: 'Load the YouTube player' })).toBeInTheDocument()
  })

  it('reports YouTube playback errors to the page', async () => {
    stubYouTubeApi()
    const onError = vi.fn()
    render(
      <YouTubePlayer videoId="dQw4w9WgXcQ" onTime={() => {}} seekSignal={null} onError={onError} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
    await waitFor(() => {
      expect(captured?.videoId).toBe('dQw4w9WgXcQ')
    })
    captured?.events?.onError?.()
    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('gives up when a blocked frame never becomes ready', async () => {
    vi.useFakeTimers()
    try {
      stubYouTubeApi()
      const onError = vi.fn()
      render(
        <YouTubePlayer videoId="dQw4w9WgXcQ" onTime={() => {}} seekSignal={null} onError={onError} />,
      )

      fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
      await act(async () => {})
      expect(captured?.videoId).toBe('dQw4w9WgXcQ')
      expect(onError).not.toHaveBeenCalled()

      act(() => {
        vi.advanceTimersByTime(12_000)
      })
      expect(onError).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('stays quiet once the player reports ready', async () => {
    vi.useFakeTimers()
    try {
      stubYouTubeApi()
      const onError = vi.fn()
      render(
        <YouTubePlayer videoId="dQw4w9WgXcQ" onTime={() => {}} seekSignal={null} onError={onError} />,
      )

      fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
      await act(async () => {})
      captured?.events?.onReady?.()
      act(() => {
        vi.advanceTimersByTime(30_000)
      })
      expect(onError).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('fails fast when time polls keep throwing on a dead frame', async () => {
    vi.useFakeTimers()
    try {
      failTime = true
      stubYouTubeApi()
      const onError = vi.fn()
      const onTime = vi.fn()
      render(
        <YouTubePlayer videoId="dQw4w9WgXcQ" onTime={onTime} seekSignal={null} onError={onError} />,
      )

      fireEvent.click(screen.getByRole('button', { name: 'Load the YouTube player' }))
      await act(async () => {})
      expect(captured?.videoId).toBe('dQw4w9WgXcQ')
      expect(onError).not.toHaveBeenCalled()

      act(() => {
        vi.advanceTimersByTime(1_000)
      })
      expect(onError).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows a placeholder when the thumbnail is blocked', () => {
    stubYouTubeApi()
    const { container } = render(
      <YouTubePlayer videoId="dQw4w9WgXcQ" onTime={() => {}} seekSignal={null} />,
    )

    const img = container.querySelector('img')
    expect(img).not.toBeNull()
    fireEvent.error(img!)
    expect(screen.getByText('YouTube thumbnail blocked')).toBeInTheDocument()
  })
})
