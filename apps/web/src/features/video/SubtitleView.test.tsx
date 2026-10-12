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
  render(
    <SubtitleView
      cues={CUES}
      time={time}
      mode={mode}
      lines={2}
      onLookup={onLookup}
      onQueue={onQueue}
      onSeek={onSeek}
    />,
  )
  return { onLookup, onQueue, onSeek }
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
        onLookup={() => {}}
        onQueue={() => {}}
        onSeek={() => {}}
      />,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
