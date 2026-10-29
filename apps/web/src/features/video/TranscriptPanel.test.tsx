import { fireEvent, render, screen } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaptionCue } from '@wortschatz/shared'
import { settingsReducer } from '../settings/settingsSlice'
import { queueReducer, type QueueItem } from './queueSlice'
import { TranscriptPanel } from './TranscriptPanel'

const CUES: CaptionCue[] = [
  { start: 1, end: 3, text: 'Hallo Welt' },
  { start: 4, end: 6, text: 'Ich fange morgen an' },
  { start: 7, end: 9, text: 'Gute Nacht' },
]

const SENTENCE = 'Hallo Welt Ich fange morgen an Gute Nacht'

function renderPanel(queue: QueueItem[] = []) {
  const onQueue = vi.fn()
  const onSeek = vi.fn()
  const onExplainPersian = vi.fn(async () => ({
    persian: 'فردا',
    persianNote: null,
    error: null,
  }))
  const store = configureStore({
    reducer: { settings: settingsReducer, videoQueue: queueReducer },
    preloadedState: { videoQueue: queue },
  })
  render(
    <Provider store={store}>
      <TranscriptPanel
        cues={CUES}
        videoKey="yt:test"
        onSeek={onSeek}
        onQueue={onQueue}
        onLookup={() => {}}
        onExplainPersian={onExplainPersian}
        openBubbleKey={null}
        onBubbleKeyChange={() => {}}
        onClose={() => {}}
      />
    </Provider>,
  )
  return { onQueue, onSeek, onExplainPersian }
}

describe('TranscriptPanel', () => {
  beforeEach(() => localStorage.clear())

  it('shows the whole transcript, not just the current cue window', () => {
    renderPanel()

    expect(screen.getByRole('button', { name: 'Queue Hallo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Queue fange' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Queue Gute' })).toBeInTheDocument()
  })

  it('queues a tapped word at its cue time and never opens a meaning', () => {
    const { onQueue, onExplainPersian } = renderPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Queue fange' }))

    expect(onQueue).toHaveBeenCalledWith(
      'fange',
      SENTENCE,
      {
        infinitive: 'anfangen',
        particle: 'an',
      },
      4,
      'Ich fange morgen an',
    )
    expect(onExplainPersian).not.toHaveBeenCalled()
  })

  it('seeks to a cue from its timestamp', () => {
    const { onSeek } = renderPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Play from 0:04' }))
    expect(onSeek).toHaveBeenCalledWith(4.01)
  })

  it('highlights words already queued for the same sentence', () => {
    renderPanel([
      {
        id: 'q1',
        surface: 'fange',
        sentence: SENTENCE,
        videoId: 'yt:test',
        videoTitle: null,
        time: 4,
        groupId: null,
        categoryId: null,
        videoKey: 'yt:test',
        infinitive: 'anfangen',
        particle: 'an',
      },
    ])

    expect(screen.getByRole('button', { name: 'Remove fange from the queue' })).toHaveAttribute(
      'data-queued',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Queue Hallo' })).not.toHaveAttribute('data-queued')
  })
})
