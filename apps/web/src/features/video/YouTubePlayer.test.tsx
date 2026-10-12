import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { YouTubePlayer } from './YouTubePlayer'

interface CapturedOptions {
  videoId: string
  events?: { onError?: () => void }
}

let captured: CapturedOptions | null = null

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
        return 0
      }
      seekTo() {}
      destroy() {}
    },
  } as unknown as Window['YT']
}

afterEach(() => {
  delete window.YT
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
})
