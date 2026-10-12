import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SubtitleView } from './SubtitleView'

const CUES = [
  { start: 1, end: 3, text: 'Hallo Welt' },
  { start: 4, end: 6, text: 'Ich fange morgen an' },
  { start: 7, end: 9, text: 'Gute Nacht' },
]

function setup(mode: 'overlay' | 'lines' = 'lines', time = 5) {
  const onLookup = vi.fn()
  const onQueue = vi.fn()
  const onSeek = vi.fn()
  const onExplainPersian = vi.fn(async () => 'خانه')
  render(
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
    />,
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
    const { container } = render(
      <SubtitleView
        cues={CUES}
        time={3.5}
        mode="overlay"
        lines={2}
        tap="ask"
        onLookup={() => {}}
        onQueue={() => {}}
        onExplainPersian={async () => null}
        onSeek={() => {}}
      />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the Persian bubble and queues on persian taps', async () => {
    const onQueue = vi.fn()
    const onLookup = vi.fn()
    render(
      <SubtitleView
        cues={CUES}
        time={5}
        mode="lines"
        lines={2}
        tap="persian"
        onLookup={onLookup}
        onQueue={onQueue}
        onExplainPersian={async () => 'فردا'}
        onSeek={() => {}}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show Persian meaning of fange' }))
    expect(onQueue).toHaveBeenCalledWith('fange', 'Hallo Welt Ich fange morgen an Gute Nacht')
    expect(await screen.findByText('فردا')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Persian meaning of fange' })).toBeInTheDocument()
  })

  it('queues without any dialog on queue taps', () => {
    const onQueue = vi.fn()
    render(
      <SubtitleView
        cues={CUES}
        time={5}
        mode="lines"
        lines={2}
        tap="queue"
        onLookup={() => {}}
        onQueue={onQueue}
        onExplainPersian={async () => null}
        onSeek={() => {}}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Queue fange' }))
    expect(onQueue).toHaveBeenCalledWith('fange', 'Hallo Welt Ich fange morgen an Gute Nacht')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
