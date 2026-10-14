import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { describe, expect, it, vi } from 'vitest'
import { SubtitleView } from './SubtitleView'
import { queueReducer } from './queueSlice'

const CUES = [
  { start: 1, end: 3, text: 'Hallo Welt' },
  { start: 4, end: 6, text: 'Ich fange morgen an' },
  { start: 7, end: 9, text: 'Gute Nacht' },
]

function setup(mode: 'overlay' | 'lines' = 'lines', time = 5) {
  const onLookup = vi.fn()
  const onQueue = vi.fn()
  const onSeek = vi.fn()
  const onExplainPersian = vi.fn(async () => ({ persian: 'خانه', persianNote: null, error: null }))
  const store = configureStore({ reducer: { videoQueue: queueReducer } })
  render(
    <Provider store={store}>
      <SubtitleView
        cues={CUES}
        time={time}
        mode={mode}
        lines={2}
        tap="ask"
        onLookup={onLookup}
        onQueue={onQueue}
        onExplainPersian={onExplainPersian}
        onSeek={onSeek}
        openBubbleKey={null}
        onBubbleKeyChange={() => {}}
      />
    </Provider>,
  )
  return { onLookup, onQueue, onSeek, onExplainPersian }
}

describe('SubtitleView', () => {
  it('shows the last lines below the video with older ones cut off', () => {
    setup('lines', 8)

    expect(screen.getByRole('button', { name: 'Look up fange' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Look up Nacht' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Look up Hallo' })).toBeNull()
  })

  it('seeks on bare cue taps but not on word taps', () => {
    const { onSeek } = setup('lines', 8)

    const items = document.querySelectorAll('li')
    fireEvent.click(items[1]!)
    expect(onSeek).toHaveBeenCalledWith(7.01)
  })

  it('recombines a split verb before looking it up', async () => {
    const { onLookup } = setup('lines', 5)

    fireEvent.keyDown(screen.getByRole('button', { name: 'Look up fange' }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Meaning: anfangen' }))
    expect(onLookup).toHaveBeenCalledWith('anfangen', 'Hallo Welt Ich fange morgen an Gute Nacht')
  })

  it('queues the raw surface form', async () => {
    const { onQueue } = setup('lines', 5)

    fireEvent.keyDown(screen.getByRole('button', { name: 'Look up fange' }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Add to queue' }))
    expect(onQueue).toHaveBeenCalledWith('fange', 'Hallo Welt Ich fange morgen an Gute Nacht')
  })

  it('overlays the single active cue on the video', () => {
    setup('overlay', 2)

    expect(screen.getByRole('button', { name: 'Look up Hallo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Look up Nacht' })).toBeNull()
  })

  it('renders nothing over gaps', () => {
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    const { container } = render(
      <Provider store={store}>
        <SubtitleView
          cues={CUES}
          time={3.5}
          mode="overlay"
          lines={2}
          tap="ask"
          onLookup={() => {}}
          onQueue={() => {}}
          onExplainPersian={async () => ({ persian: null, persianNote: null, error: 'Nothing came back.' })}
          onSeek={() => {}}
          openBubbleKey={null}
          onBubbleKeyChange={() => {}}
        />
      </Provider>,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the Persian bubble and queues on persian taps', async () => {
    const onQueue = vi.fn()
    const onLookup = vi.fn()
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({ reducer: { videoQueue: queueReducer } })
      return (
        <Provider store={store}>
          <SubtitleView
            cues={CUES}
            time={5}
            mode="lines"
            lines={2}
            tap="persian"
            onLookup={onLookup}
            onQueue={onQueue}
            onExplainPersian={async () => ({ persian: 'فردا', persianNote: null, error: null })}
            onSeek={() => {}}
            openBubbleKey={openBubbleKey}
            onBubbleKeyChange={setOpenBubbleKey}
          />
        </Provider>
      )
    }
    render(<Wrapper />)

    fireEvent.click(screen.getByRole('button', { name: 'Show Persian meaning of fange' }))
    expect(onQueue).toHaveBeenCalledWith('fange', 'Hallo Welt Ich fange morgen an Gute Nacht')
    expect(await screen.findByText('فردا')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Persian meaning of fange' })).toBeInTheDocument()
  })

  it('shows the miss reason with a retry when Persian comes back empty', async () => {
    const onExplainPersian = vi.fn(async () => ({ persian: null, persianNote: null, error: 'Too many lookups.' }))
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({ reducer: { videoQueue: queueReducer } })
      return (
        <Provider store={store}>
          <SubtitleView
            cues={CUES}
            time={5}
            mode="lines"
            lines={2}
            tap="persian"
            onLookup={() => {}}
            onQueue={() => {}}
            onExplainPersian={onExplainPersian}
            onSeek={() => {}}
            openBubbleKey={openBubbleKey}
            onBubbleKeyChange={setOpenBubbleKey}
          />
        </Provider>
      )
    }
    render(<Wrapper />)

    fireEvent.click(screen.getByRole('button', { name: 'Show Persian meaning of fange' }))
    expect(await screen.findByText('Too many lookups.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onExplainPersian).toHaveBeenCalledTimes(2)
  })

  it('queues without any dialog on queue taps', () => {
    const onQueue = vi.fn()
    const store = configureStore({ reducer: { videoQueue: queueReducer } })
    render(
      <Provider store={store}>
        <SubtitleView
          cues={CUES}
          time={5}
          mode="lines"
          lines={2}
          tap="queue"
          onLookup={() => {}}
          onQueue={onQueue}
          onExplainPersian={async () => ({ persian: null, persianNote: null, error: null })}
          onSeek={() => {}}
          openBubbleKey={null}
          onBubbleKeyChange={() => {}}
        />
      </Provider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Queue fange' }))
    expect(onQueue).toHaveBeenCalledWith('fange', 'Hallo Welt Ich fange morgen an Gute Nacht')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes the first bubble when another word is tapped', async () => {
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({ reducer: { videoQueue: queueReducer } })
      return (
        <Provider store={store}>
          <SubtitleView
            cues={CUES}
            time={8}
            mode="lines"
            lines={2}
            tap="persian"
            onLookup={() => {}}
            onQueue={() => {}}
            onExplainPersian={async () => ({ persian: 'ترجمه', persianNote: null, error: null })}
            onSeek={() => {}}
            openBubbleKey={openBubbleKey}
            onBubbleKeyChange={setOpenBubbleKey}
          />
        </Provider>
      )
    }
    render(<Wrapper />)

    fireEvent.click(screen.getByRole('button', { name: 'Show Persian meaning of fange' }))
    expect(
      await screen.findByRole('dialog', { name: 'Persian meaning of fange' }),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show Persian meaning of Nacht' }))
    expect(
      await screen.findByRole('dialog', { name: 'Persian meaning of Nacht' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Persian meaning of fange' })).toBeNull()
  })

  it('shows the separable infinitive and the persian note in the bubble', async () => {
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({ reducer: { videoQueue: queueReducer } })
      return (
        <Provider store={store}>
          <SubtitleView
            cues={CUES}
            time={5}
            mode="lines"
            lines={2}
            tap="persian"
            onLookup={() => {}}
            onQueue={() => {}}
            onExplainPersian={async () => ({ persian: 'شروع کردن', persianNote: 'یعنی کاری را آغاز کردن', error: null })}
            onSeek={() => {}}
            openBubbleKey={openBubbleKey}
            onBubbleKeyChange={setOpenBubbleKey}
          />
        </Provider>
      )
    }
    render(<Wrapper />)

    fireEvent.click(screen.getByRole('button', { name: 'Show Persian meaning of fange' }))
    expect(await screen.findByText('شروع کردن')).toBeInTheDocument()
    expect(screen.getByText('یعنی کاری را آغاز کردن')).toBeInTheDocument()
    expect(screen.getByText('fange … an → anfangen')).toBeInTheDocument()
  })
})
