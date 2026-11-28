import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MODEL_ID } from '@wortschatz/shared'
import { SubtitleView } from './SubtitleView'
import { queueReducer, type QueueItem } from './queueSlice'
import { clearPersianMemory, writePersianCache } from './persianCache'
import { persistCachedResults, type CachedLookup } from './queueResults'
import {
  DEFAULT_SUBTITLE_LAYOUT,
  readSubtitleLayout,
  writeSubtitleLayout,
  type SubtitleLayout,
} from './subtitleLayout'
import { setSubtitleBlur, settingsReducer } from '../settings/settingsSlice'

const CUES = [
  { start: 1, end: 3, text: 'Hallo Welt' },
  { start: 4, end: 6, text: 'Ich fange morgen an' },
  { start: 7, end: 9, text: 'Gute Nacht' },
]

function setup(
  mode: 'overlay' | 'lines' = 'lines',
  time = 5,
  layout?: SubtitleLayout,
  onLayoutChange?: (layout: SubtitleLayout, commit?: boolean) => void,
  moveMode = false,
  onMoveModeChange?: (active: boolean) => void,
  overlayLines = 1,
) {
  const onLookup = vi.fn()
  const onQueue = vi.fn()
  const onSeek = vi.fn()
  const onExplainPersian = vi.fn(async () => ({ persian: 'خانه', persianNote: null, error: null }))
  const store = configureStore({ reducer: { settings: settingsReducer, videoQueue: queueReducer } })
  render(
    <Provider store={store}>
      <SubtitleView
        cues={CUES}
        time={time}
        mode={mode}
        lines={2}
        overlayLines={overlayLines}
        layout={layout}
        onLayoutChange={onLayoutChange}
        moveMode={moveMode}
        onMoveModeChange={onMoveModeChange}
        tap="queue"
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
  beforeEach(() => {
    localStorage.clear()
    clearPersianMemory()
  })

  it('shows the last lines below the video with older ones cut off', () => {
    setup('lines', 8)

    expect(screen.getByRole('button', { name: 'Queue fange' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Queue Nacht' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Queue Hallo' })).toBeNull()
    expect(document.querySelector('[data-subtitle-tone]')).toHaveAttribute(
      'data-subtitle-tone',
      'page',
    )
  })

  it('seeks on bare cue taps but not on word taps', () => {
    const { onSeek } = setup('lines', 8)

    const items = document.querySelectorAll('li')
    fireEvent.click(items[1]!)
    expect(onSeek).toHaveBeenCalledWith(7.01)
  })

  it('sends the tapped word unchanged and lets the model resolve the split', async () => {
    const onLookup = vi.fn()
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({
        reducer: { settings: settingsReducer, videoQueue: queueReducer },
      })
      return (
        <Provider store={store}>
          <SubtitleView
            cues={CUES}
            time={5}
            mode="lines"
            lines={2}
            tap="persian_only"
            onLookup={onLookup}
            onQueue={() => {}}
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
    expect(
      await screen.findByRole('dialog', { name: 'Persian meaning of fange' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('fange … an → anfangen')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Full meaning' }))
    expect(onLookup).toHaveBeenCalledWith(
      'fange',
      'Hallo Welt Ich fange morgen an Gute Nacht',
      'Ich fange morgen an',
    )
  })

  it('opens the full entry for the recognised unit when the instant answer found one', async () => {
    const onLookup = vi.fn()
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({
        reducer: { settings: settingsReducer, videoQueue: queueReducer },
      })
      return (
        <Provider store={store}>
          <SubtitleView
            cues={CUES}
            time={5}
            mode="lines"
            lines={2}
            tap="persian_only"
            onLookup={onLookup}
            onQueue={() => {}}
            onExplainPersian={async () => ({
              persian: 'شروع کردن',
              persianNote: 'در این جمله',
              lemma: 'anfangen',
              formNote: 'فعل جداشدنی',
              error: null,
            })}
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
    // The bubble names the recognised unit and its split-form note.
    expect(screen.getByText('anfangen')).toBeInTheDocument()
    expect(screen.getByText('فعل جداشدنی')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Full meaning' }))
    expect(onLookup).toHaveBeenCalledWith(
      'anfangen',
      'Hallo Welt Ich fange morgen an Gute Nacht',
      'Ich fange morgen an',
    )
  })

  it('queues the raw surface form', () => {
    const { onQueue } = setup('lines', 5)

    fireEvent.click(screen.getByRole('button', { name: 'Queue fange' }))
    expect(onQueue).toHaveBeenCalledWith(
      'fange',
      'Hallo Welt Ich fange morgen an Gute Nacht',
      4,
      'Ich fange morgen an',
    )
  })

  it('highlights a word that is already in this video queue', () => {
    const queued: QueueItem = {
      id: 'q1',
      surface: 'fange',
      sentence: 'Hallo Welt Ich fange morgen an Gute Nacht',
      videoId: 'yt:test',
      videoTitle: null,
      time: 5,
      groupId: null,
      categoryId: null,
      videoKey: 'yt:test',
      infinitive: 'anfangen',
      particle: 'an',
    }
    const store = configureStore({
      reducer: { settings: settingsReducer, videoQueue: queueReducer },
      preloadedState: { videoQueue: [queued] },
    })
    render(
      <Provider store={store}>
        <SubtitleView
          cues={CUES}
          time={5}
          mode="lines"
          lines={2}
          tap="persian_only"
          onLookup={() => {}}
          onQueue={() => {}}
          onExplainPersian={async () => ({ persian: 'فردا', persianNote: null, error: null })}
          onSeek={() => {}}
          openBubbleKey={null}
          onBubbleKeyChange={() => {}}
          videoKey="yt:test"
        />
      </Provider>,
    )

    expect(screen.getByRole('button', { name: 'Show Persian meaning of fange' })).toHaveAttribute(
      'data-queued',
      'true',
    )
    expect(
      screen.getByRole('button', { name: 'Show Persian meaning of morgen' }),
    ).not.toHaveAttribute('data-queued')
  })

  it('highlights every word of a queued phrase and adds any word on tap', () => {
    const sentence = 'Angst vor dem Sprung'
    const cues = [{ start: 1, end: 3, text: sentence }]
    const queued: QueueItem = {
      id: 'q1',
      surface: 'Angst',
      sentence,
      videoId: 'yt:test',
      videoTitle: null,
      time: 1,
      groupId: null,
      categoryId: null,
      videoKey: 'yt:test',
      persianLemma: 'Angst vor',
    }
    const onQueue = vi.fn()
    const store = configureStore({
      reducer: { settings: settingsReducer, videoQueue: queueReducer },
      preloadedState: { videoQueue: [queued] },
    })
    render(
      <Provider store={store}>
        <SubtitleView
          cues={cues}
          time={1}
          mode="lines"
          lines={2}
          tap="queue"
          onLookup={() => {}}
          onQueue={onQueue}
          onExplainPersian={async () => ({ persian: 'ترس', persianNote: null, error: null })}
          onSeek={() => {}}
          openBubbleKey={null}
          onBubbleKeyChange={() => {}}
          videoKey="yt:test"
        />
      </Provider>,
    )

    expect(screen.getByRole('button', { name: 'Remove Angst from the queue' })).toHaveAttribute(
      'data-queued',
      'true',
    )
    // "vor" is highlighted by the phrase, but its own entry is not queued yet,
    // so a tap adds the word instead of removing the phrase.
    expect(screen.getByRole('button', { name: 'Queue vor' })).toHaveAttribute('data-queued', 'true')
    // Other words in the same line stay ordinary.
    expect(screen.getByRole('button', { name: 'Queue dem' })).not.toHaveAttribute('data-queued')

    fireEvent.click(screen.getByRole('button', { name: 'Queue vor' }))
    expect(onQueue).toHaveBeenCalledWith('vor', sentence, 1, sentence)
  })

  it('highlights a phrase stored as its own row', () => {
    const sentence = 'Angst vor dem Sprung'
    const cues = [{ start: 1, end: 3, text: sentence }]
    const queued: QueueItem = {
      id: 'q2',
      surface: 'Angst vor',
      sentence,
      videoId: 'yt:test',
      videoTitle: null,
      time: 1,
      groupId: null,
      categoryId: null,
      videoKey: 'yt:test',
      persianLemma: 'Angst vor',
    }
    const store = configureStore({
      reducer: { settings: settingsReducer, videoQueue: queueReducer },
      preloadedState: { videoQueue: [queued] },
    })
    render(
      <Provider store={store}>
        <SubtitleView
          cues={cues}
          time={1}
          mode="lines"
          lines={2}
          tap="queue"
          onLookup={() => {}}
          onQueue={() => {}}
          onExplainPersian={async () => ({ persian: 'ترس', persianNote: null, error: null })}
          onSeek={() => {}}
          openBubbleKey={null}
          onBubbleKeyChange={() => {}}
          videoKey="yt:test"
        />
      </Provider>,
    )

    expect(screen.getByRole('button', { name: 'Queue Angst' })).toHaveAttribute(
      'data-queued',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Queue vor' })).toHaveAttribute('data-queued', 'true')
    expect(screen.getByRole('button', { name: 'Queue dem' })).not.toHaveAttribute('data-queued')
  })

  it('overlays the single active cue on the video', () => {
    setup('overlay', 2)

    expect(screen.getByRole('button', { name: 'Queue Hallo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Queue fange' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Queue Nacht' })).toBeNull()
    const overlay = document.querySelector('[data-subtitle-x="50"]') as HTMLElement
    expect(overlay).not.toBeNull()
    expect(overlay.style.left).toBe('50%')
    expect(overlay.style.top).toBe('84%')
    expect(overlay).toHaveAttribute('data-subtitle-font-size', '18')
    expect(overlay).toHaveAttribute('data-subtitle-move-mode', 'false')
    expect(overlay.querySelector('[data-subtitle-tone]')).toHaveAttribute(
      'data-subtitle-tone',
      'video',
    )
    // The grips are editing affordances: outside a move session they are not
    // rendered at all, so they cannot float over the picture.
    expect(screen.queryByRole('button', { name: 'Drag subtitles' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Resize subtitles' })).toBeNull()
  })

  it('blurs the caption box unless the viewer turned the blur off', () => {
    const store = configureStore({
      reducer: { settings: settingsReducer, videoQueue: queueReducer },
    })
    render(
      <Provider store={store}>
        <SubtitleView
          cues={CUES}
          time={2}
          mode="overlay"
          lines={2}
          tap="queue"
          onLookup={() => {}}
          onQueue={() => {}}
          onExplainPersian={async () => ({ persian: 'خانه', persianNote: null, error: null })}
          onSeek={() => {}}
          openBubbleKey={null}
          onBubbleKeyChange={() => {}}
        />
      </Provider>,
    )

    const overlay = document.querySelector('[data-subtitle-x="50"]') as HTMLElement
    const box = overlay.querySelector('.bg-black\\/75') as HTMLElement
    expect(box).toHaveClass('backdrop-blur-md')

    act(() => {
      store.dispatch(setSubtitleBlur(false))
    })
    expect(box).not.toHaveClass('backdrop-blur-md')
  })

  it('keeps earlier cues visible and tappable in the overlay', () => {
    const { onQueue } = setup('overlay', 8, undefined, undefined, false, undefined, 3)

    const overlay = document.querySelector('[data-subtitle-x="50"]') as HTMLElement
    expect(overlay.querySelectorAll('[data-active-cue="true"]')).toHaveLength(1)
    expect(overlay.querySelector('[data-active-cue="true"]')).toHaveTextContent('Gute Nacht')
    expect(screen.getByRole('button', { name: 'Queue Hallo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Queue fange' })).toBeInTheDocument()

    // An older line still queues against its own cue start and context.
    fireEvent.click(screen.getByRole('button', { name: 'Queue Hallo' }))
    expect(onQueue).toHaveBeenCalledWith(
      'Hallo',
      'Hallo Welt Ich fange morgen an Gute Nacht',
      1,
      'Hallo Welt',
    )
  })

  it('reveals both subtitle grips only during a move session', () => {
    const onMoveModeChange = vi.fn()
    setup('overlay', 2, undefined, undefined, true, onMoveModeChange)

    const grip = screen.getByRole('button', { name: 'Drag subtitles' })
    expect(grip).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resize subtitles' })).toBeInTheDocument()
    expect(document.querySelector('[data-subtitle-move-mode="true"]')).not.toBeNull()
  })

  it('places overlaid subtitles exactly where the viewer put them and scales the text', () => {
    setup('overlay', 2, { x: 27.5, y: 31.25, fontSize: 26 })

    const overlay = document.querySelector('[data-subtitle-x="27.5"]') as HTMLElement
    expect(overlay).not.toBeNull()
    expect(overlay.style.left).toBe('27.5%')
    expect(overlay.style.top).toBe('31.25%')
    expect(overlay.querySelector('p')).toHaveStyle({ fontSize: '26px' })
  })

  it('remembers the subtitle layout per video', () => {
    writeSubtitleLayout('yt:one', { x: 27.5, y: 31.25, fontSize: 24 })
    writeSubtitleLayout('yt:one', { x: 60, y: 40, fontSize: 26 })

    expect(readSubtitleLayout('yt:one')).toEqual({ x: 60, y: 40, fontSize: 26, width: 80 })
    expect(readSubtitleLayout('yt:two')).toEqual(DEFAULT_SUBTITLE_LAYOUT)

    // The old top/middle/bottom presets migrate to the matching height.
    localStorage.setItem(`wortschatz.subtitlePosition.v1:${encodeURIComponent('yt:legacy')}`, 'top')
    expect(readSubtitleLayout('yt:legacy')).toEqual({
      ...DEFAULT_SUBTITLE_LAYOUT,
      y: 18,
    })
  })

  it('drags the overlay to an exact position and commits on release', () => {
    const onLayoutChange = vi.fn()
    const onMoveModeChange = vi.fn()
    const store = configureStore({
      reducer: { settings: settingsReducer, videoQueue: queueReducer },
    })
    const { container } = render(
      <Provider store={store}>
        <div data-testid="stage" className="relative">
          <SubtitleView
            cues={CUES}
            time={2}
            mode="overlay"
            lines={2}
            layout={{ x: 50, y: 50, fontSize: 18 }}
            onLayoutChange={onLayoutChange}
            moveMode
            onMoveModeChange={onMoveModeChange}
            tap="queue"
            onLookup={() => {}}
            onQueue={() => {}}
            onExplainPersian={async () => ({ persian: null, persianNote: null, error: null })}
            onSeek={() => {}}
            openBubbleKey={null}
            onBubbleKeyChange={() => {}}
          />
        </div>
      </Provider>,
    )
    const stage = container.querySelector('[data-testid="stage"]') as HTMLElement
    const overlay = document.querySelector('[data-subtitle-x="50"]') as HTMLElement
    stage.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 800, height: 450, right: 800, bottom: 450 }) as DOMRect
    overlay.getBoundingClientRect = () =>
      ({ left: 360, top: 210, width: 80, height: 30, right: 440, bottom: 240 }) as DOMRect

    const grip = screen.getByRole('button', { name: 'Drag subtitles' })
    fireEvent.pointerDown(grip, { pointerId: 1, clientX: 400, clientY: 225 })
    fireEvent.pointerMove(grip, { pointerId: 1, clientX: 500, clientY: 325 })

    const moved = onLayoutChange.mock.calls.at(-1)?.[0] as SubtitleLayout
    expect(moved).toMatchObject({ x: 62.5, y: 72.22, fontSize: 18 })
    expect(onLayoutChange.mock.calls.at(-1)?.[1]).toBe(false)

    fireEvent.pointerUp(grip, { pointerId: 1, clientX: 500, clientY: 325 })
    expect(onLayoutChange).toHaveBeenLastCalledWith(moved, true)
    expect(onMoveModeChange).toHaveBeenCalledWith(false)
  })

  it('resizes the overlay width around its centre and commits on release', () => {
    const onLayoutChange = vi.fn()
    const store = configureStore({
      reducer: { settings: settingsReducer, videoQueue: queueReducer },
    })
    const { container } = render(
      <Provider store={store}>
        <div data-testid="stage" className="relative">
          <SubtitleView
            cues={CUES}
            time={2}
            mode="overlay"
            lines={2}
            layout={{ x: 50, y: 50, fontSize: 18, width: 80 }}
            onLayoutChange={onLayoutChange}
            moveMode
            onMoveModeChange={() => {}}
            tap="queue"
            onLookup={() => {}}
            onQueue={() => {}}
            onExplainPersian={async () => ({ persian: null, persianNote: null, error: null })}
            onSeek={() => {}}
            openBubbleKey={null}
            onBubbleKeyChange={() => {}}
          />
        </div>
      </Provider>,
    )
    const stage = container.querySelector('[data-testid="stage"]') as HTMLElement
    const overlay = document.querySelector('[data-subtitle-x="50"]') as HTMLElement
    stage.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 800, height: 450, right: 800, bottom: 450 }) as DOMRect
    overlay.getBoundingClientRect = () =>
      ({ left: 320, top: 210, width: 640, height: 30, right: 960, bottom: 240 }) as DOMRect

    const grip = screen.getByRole('button', { name: 'Resize subtitles' })
    fireEvent.pointerDown(grip, { pointerId: 2, clientX: 960, clientY: 225 })
    fireEvent.pointerMove(grip, { pointerId: 2, clientX: 1000, clientY: 225 })

    // The centre is fixed, so 40px on one side widens the box by 80px (10%).
    const resized = onLayoutChange.mock.calls.at(-1)?.[0] as SubtitleLayout
    expect(resized).toMatchObject({ x: 50, y: 50, width: 90 })

    fireEvent.pointerUp(grip, { pointerId: 2, clientX: 1000, clientY: 225 })
    expect(onLayoutChange).toHaveBeenLastCalledWith(resized, true)
  })

  it('renders nothing over gaps', () => {
    const store = configureStore({
      reducer: { settings: settingsReducer, videoQueue: queueReducer },
    })
    const { container } = render(
      <Provider store={store}>
        <SubtitleView
          cues={CUES}
          time={3.5}
          mode="overlay"
          lines={2}
          tap="queue"
          onLookup={() => {}}
          onQueue={() => {}}
          onExplainPersian={async () => ({
            persian: null,
            persianNote: null,
            error: 'Nothing came back.',
          })}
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
      const store = configureStore({
        reducer: { settings: settingsReducer, videoQueue: queueReducer },
      })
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
    expect(onQueue).toHaveBeenCalledWith(
      'fange',
      'Hallo Welt Ich fange morgen an Gute Nacht',
      4,
      'Ich fange morgen an',
    )
    expect(await screen.findByText('فردا')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Persian meaning of fange' })).toBeInTheDocument()
  })

  it('reuses a hover prefetch for an instant tap', async () => {
    const onExplainPersian = vi.fn(async () => ({
      persian: 'فردا',
      persianNote: null,
      error: null,
    }))
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({
        reducer: { settings: settingsReducer, videoQueue: queueReducer },
      })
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

    const button = screen.getByRole('button', { name: 'Show Persian meaning of fange' })
    fireEvent.mouseEnter(button)
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(onExplainPersian).toHaveBeenCalledTimes(1)

    fireEvent.click(button)
    expect(await screen.findByText('فردا')).toBeInTheDocument()
    expect(onExplainPersian).toHaveBeenCalledTimes(1)
  })

  it('uses a saved answer instantly instead of asking again', async () => {
    const sentence = 'Hallo Welt Ich fange morgen an Gute Nacht'
    writePersianCache(
      'yt:test',
      'Hallo',
      sentence,
      {
        persian: 'سلام',
        persianNote: null,
        error: null,
        source: 'library',
      },
      DEFAULT_MODEL_ID,
    )
    const onExplainPersian = vi.fn()
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({
        reducer: { settings: settingsReducer, videoQueue: queueReducer },
      })
      return (
        <Provider store={store}>
          <SubtitleView
            cues={CUES}
            time={2}
            mode="overlay"
            lines={2}
            tap="persian_only"
            onLookup={() => {}}
            onQueue={() => {}}
            onExplainPersian={onExplainPersian}
            onSeek={() => {}}
            openBubbleKey={openBubbleKey}
            onBubbleKeyChange={setOpenBubbleKey}
            videoKey="yt:test"
          />
        </Provider>
      )
    }
    render(<Wrapper />)

    fireEvent.click(screen.getByRole('button', { name: 'Show Persian meaning of Hallo' }))
    expect(await screen.findByText('سلام')).toBeInTheDocument()
    expect(screen.getByText('From your library')).toBeInTheDocument()
    expect(onExplainPersian).not.toHaveBeenCalled()
  })

  it('reuses a full queue entry for the same sentence without asking again', async () => {
    const sentence = 'Hallo Welt Ich fange morgen an Gute Nacht'
    const item: QueueItem = {
      id: 'queued-hallo',
      surface: 'Hallo',
      sentence,
      videoId: null,
      videoTitle: null,
      time: 2,
      groupId: null,
      categoryId: null,
      videoKey: 'yt:test',
    }
    persistCachedResults(
      [
        {
          item,
          word: {
            lemma: 'Haus',
            type: 'noun',
            cefrLevel: 'A1',
            details: { article: 'das', plural: 'Häuser' },
            meanings: [
              {
                isMain: true,
                persian: 'درود',
                germanExplanation: 'Ein Gebäude.',
                examples: [{ de: 'Das Haus ist groß.' }, { de: 'Die Häuser sind alt.' }],
              },
            ],
            contextMeaning: 'سلام',
            contextNote: 'در این جمله',
            needsReview: false,
            reviewNote: null,
          } as CachedLookup['word'],
        },
      ],
      'yt:test',
    )
    const onExplainPersian = vi.fn()
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({
        reducer: { settings: settingsReducer, videoQueue: queueReducer },
      })
      return (
        <Provider store={store}>
          <SubtitleView
            cues={CUES}
            time={2}
            mode="overlay"
            lines={2}
            tap="persian_only"
            onLookup={() => {}}
            onQueue={() => {}}
            onExplainPersian={onExplainPersian}
            onSeek={() => {}}
            openBubbleKey={openBubbleKey}
            onBubbleKeyChange={setOpenBubbleKey}
            videoKey="yt:test"
          />
        </Provider>
      )
    }
    render(<Wrapper />)

    fireEvent.click(screen.getByRole('button', { name: 'Show Persian meaning of Hallo' }))
    expect(await screen.findByText('سلام')).toBeInTheDocument()
    // The same cached entry carries the sentence-specific explanation.
    expect(screen.getByText('در این جمله')).toBeInTheDocument()
    expect(onExplainPersian).not.toHaveBeenCalled()
  })

  it('falls back to the main meaning when the cached entry has no context meaning', async () => {
    const sentence = 'Hallo Welt Ich fange morgen an Gute Nacht'
    const item: QueueItem = {
      id: 'queued-hallo',
      surface: 'Hallo',
      sentence,
      videoId: null,
      videoTitle: null,
      time: 2,
      groupId: null,
      categoryId: null,
      videoKey: 'yt:test',
    }
    persistCachedResults(
      [
        {
          item,
          word: {
            lemma: 'Haus',
            type: 'noun',
            cefrLevel: 'A1',
            details: { article: 'das', plural: 'Häuser' },
            meanings: [
              {
                isMain: true,
                persian: 'درود',
                germanExplanation: 'Ein Gebäude.',
                examples: [{ de: 'Das Haus ist groß.' }, { de: 'Die Häuser sind alt.' }],
              },
            ],
            contextMeaning: null,
            contextNote: null,
            needsReview: false,
            reviewNote: null,
          } as CachedLookup['word'],
        },
      ],
      'yt:test',
    )
    const onExplainPersian = vi.fn()
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({
        reducer: { settings: settingsReducer, videoQueue: queueReducer },
      })
      return (
        <Provider store={store}>
          <SubtitleView
            cues={CUES}
            time={2}
            mode="overlay"
            lines={2}
            tap="persian_only"
            onLookup={() => {}}
            onQueue={() => {}}
            onExplainPersian={onExplainPersian}
            onSeek={() => {}}
            openBubbleKey={openBubbleKey}
            onBubbleKeyChange={setOpenBubbleKey}
            videoKey="yt:test"
          />
        </Provider>
      )
    }
    render(<Wrapper />)

    fireEvent.click(screen.getByRole('button', { name: 'Show Persian meaning of Hallo' }))
    expect(await screen.findByText('درود')).toBeInTheDocument()
    expect(onExplainPersian).not.toHaveBeenCalled()
  })

  it('removes a queued word without reopening the bubble on persian taps', () => {
    const sentence = 'Hallo Welt Ich fange morgen an Gute Nacht'
    const queued: QueueItem = {
      id: 'q1',
      surface: 'fange',
      sentence,
      videoId: 'yt:test',
      videoTitle: null,
      time: 5,
      groupId: null,
      categoryId: null,
      videoKey: 'yt:test',
      infinitive: 'anfangen',
      particle: 'an',
    }
    const onQueue = vi.fn()
    const onExplainPersian = vi.fn()
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({
        reducer: { settings: settingsReducer, videoQueue: queueReducer },
        preloadedState: { videoQueue: [queued] },
      })
      return (
        <Provider store={store}>
          <SubtitleView
            cues={CUES}
            time={5}
            mode="lines"
            lines={2}
            tap="persian"
            onLookup={() => {}}
            onQueue={onQueue}
            onExplainPersian={onExplainPersian}
            onSeek={() => {}}
            openBubbleKey={openBubbleKey}
            onBubbleKeyChange={setOpenBubbleKey}
            videoKey="yt:test"
          />
        </Provider>
      )
    }
    render(<Wrapper />)

    const button = screen.getByRole('button', { name: 'Show Persian meaning of fange' })
    // Removing a queued word must not start a prefetch either: that tap shows
    // no bubble, so the request would be wasted.
    fireEvent.pointerDown(button)
    expect(onExplainPersian).not.toHaveBeenCalled()
    fireEvent.click(button)
    expect(onQueue).toHaveBeenCalledWith('fange', sentence, 4, 'Ich fange morgen an')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onExplainPersian).not.toHaveBeenCalled()
  })

  it('starts a prefetch on pointerdown so touch taps have a head start', async () => {
    const onExplainPersian = vi.fn(async () => ({
      persian: 'فردا',
      persianNote: null,
      error: null,
    }))
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({
        reducer: { settings: settingsReducer, videoQueue: queueReducer },
      })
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

    const button = screen.getByRole('button', { name: 'Show Persian meaning of fange' })
    fireEvent.pointerDown(button)
    expect(onExplainPersian).toHaveBeenCalledTimes(1)

    fireEvent.click(button)
    expect(await screen.findByText('فردا')).toBeInTheDocument()
    expect(onExplainPersian).toHaveBeenCalledTimes(1)
  })

  it('shows the miss reason with a retry when Persian comes back empty', async () => {
    const onExplainPersian = vi.fn(async () => ({
      persian: null,
      persianNote: null,
      error: 'Too many lookups.',
    }))
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({
        reducer: { settings: settingsReducer, videoQueue: queueReducer },
      })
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
    const store = configureStore({
      reducer: { settings: settingsReducer, videoQueue: queueReducer },
    })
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
    expect(onQueue).toHaveBeenCalledWith(
      'fange',
      'Hallo Welt Ich fange morgen an Gute Nacht',
      4,
      'Ich fange morgen an',
    )
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes the first bubble when another word is tapped', async () => {
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({
        reducer: { settings: settingsReducer, videoQueue: queueReducer },
      })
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

  it('sends a verb whose particle is on the next line unchanged', async () => {
    const cues = [
      { start: 1, end: 3, text: 'Ich fange morgen' },
      { start: 4, end: 6, text: 'mit dem Training an' },
      { start: 7, end: 9, text: 'Gute Nacht' },
    ]
    const onQueue = vi.fn()
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({
        reducer: { settings: settingsReducer, videoQueue: queueReducer },
      })
      return (
        <Provider store={store}>
          <SubtitleView
            cues={cues}
            time={2}
            mode="lines"
            lines={3}
            tap="persian"
            onLookup={() => {}}
            onQueue={onQueue}
            onExplainPersian={async () => ({
              persian: 'شروع کردن',
              persianNote: null,
              error: null,
            })}
            onSeek={() => {}}
            openBubbleKey={openBubbleKey}
            onBubbleKeyChange={setOpenBubbleKey}
          />
        </Provider>
      )
    }
    render(<Wrapper />)

    fireEvent.click(screen.getByRole('button', { name: 'Show Persian meaning of fange' }))
    expect(onQueue).toHaveBeenCalledWith(
      'fange',
      'Ich fange morgen mit dem Training an Gute Nacht',
      1,
      'Ich fange morgen',
    )
    expect(
      await screen.findByRole('dialog', { name: 'Persian meaning of fange' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('fange … an → anfangen')).toBeNull()
  })

  it('pauses auto-focus on manual scroll and resumes from the jump button', () => {
    const scrollSpy = vi.fn()
    window.HTMLElement.prototype.scrollIntoView = scrollSpy
    try {
      const store = configureStore({
        reducer: { settings: settingsReducer, videoQueue: queueReducer },
      })
      const view = (time: number) => (
        <Provider store={store}>
          <SubtitleView
            cues={CUES}
            time={time}
            mode="lines"
            lines={2}
            tap="queue"
            onLookup={() => {}}
            onQueue={() => {}}
            onExplainPersian={async () => ({ persian: null, persianNote: null, error: null })}
            onSeek={() => {}}
            openBubbleKey={null}
            onBubbleKeyChange={() => {}}
          />
        </Provider>
      )
      const { rerender } = render(view(5))
      // Mounting with a live cue focuses it once.
      expect(scrollSpy).toHaveBeenCalledTimes(1)
      expect(store.getState().settings.subtitleFollow).toBe(true)

      // The user takes the scroll: follow pauses and the jump button appears.
      fireEvent.wheel(screen.getByRole('list', { name: 'Subtitles' }))
      expect(store.getState().settings.subtitleFollow).toBe(false)
      expect(screen.getByRole('button', { name: 'Current line' })).toBeInTheDocument()

      // New cues keep rendering but no longer yank the scroll.
      rerender(view(8))
      expect(scrollSpy).toHaveBeenCalledTimes(1)

      // The jump button re-enables follow and focuses the live cue.
      fireEvent.click(screen.getByRole('button', { name: 'Current line' }))
      expect(store.getState().settings.subtitleFollow).toBe(true)
      expect(scrollSpy).toHaveBeenCalledTimes(2)
      expect(screen.queryByRole('button', { name: 'Current line' })).toBeNull()
    } finally {
      // jsdom has no scrollIntoView; restore the hole for other tests.
      delete (window.HTMLElement.prototype as unknown as Record<string, unknown>)['scrollIntoView']
    }
  })

  it('shows the tapped word and its sentence explanation in the bubble', async () => {
    function Wrapper() {
      const [openBubbleKey, setOpenBubbleKey] = useState<string | null>(null)
      const store = configureStore({
        reducer: { settings: settingsReducer, videoQueue: queueReducer },
      })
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
            onExplainPersian={async () => ({
              persian: 'شروع کردن',
              persianNote: 'یعنی کاری را آغاز کردن',
              error: null,
            })}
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
    expect(screen.getByRole('dialog', { name: 'Persian meaning of fange' })).toHaveTextContent(
      'fange',
    )
    expect(screen.queryByText('fange … an → anfangen')).toBeNull()
  })
})
