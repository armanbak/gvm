import { beforeEach, describe, expect, it } from 'vitest'
import {
  forgetLocalVideo,
  getLocalVideo,
  listLocalVideos,
  rememberLocalVideo,
  updateLocalVideoPosition,
} from './localLibrary'

// The unit config runs `.test.ts` files in node, where localStorage is missing.
if (typeof localStorage === 'undefined') {
  const store = new Map<string, string>()
  const stub = {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => void store.set(key, String(value)),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  }
  Object.defineProperty(globalThis, 'localStorage', { value: stub, configurable: true })
}

const CUES = [
  { start: 1, end: 3, text: 'Hallo Welt' },
  { start: 4, end: 6, text: 'Ich fange morgen an' },
]

function remember(name = 'clip.mp4', overrides: Partial<Parameters<typeof rememberLocalVideo>[0]> = {}) {
  return rememberLocalVideo({
    videoKey: `local:${name}:5:1700000000000`,
    name,
    size: 5,
    lastModified: 1700000000000,
    type: 'video/mp4',
    subtitleName: 'clip.vtt',
    cues: CUES,
    ...overrides,
  })
}

describe('localLibrary', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('remembers a played file with its subtitles', () => {
    const entry = remember()
    expect(entry.positionSeconds).toBe(0)
    const listed = listLocalVideos()
    expect(listed).toHaveLength(1)
    expect(listed[0]).toMatchObject({
      videoKey: 'local:clip.mp4:5:1700000000000',
      name: 'clip.mp4',
      subtitleName: 'clip.vtt',
      cues: CUES,
    })
    expect(getLocalVideo(entry.videoKey)?.name).toBe('clip.mp4')
    expect(getLocalVideo('local:missing')).toBeNull()
    expect(getLocalVideo(null)).toBeNull()
  })

  it('keeps the resume position when the same file is remembered again', () => {
    const first = remember()
    updateLocalVideoPosition(first.videoKey, 42, 600)
    const again = remember()
    expect(again.positionSeconds).toBe(42)
    expect(again.durationSeconds).toBe(600)
    expect(listLocalVideos()).toHaveLength(1)
  })

  it('saves positions only for remembered files', () => {
    updateLocalVideoPosition('local:unknown', 10)
    expect(listLocalVideos()).toHaveLength(0)

    const entry = remember()
    updateLocalVideoPosition(entry.videoKey, 12.9)
    expect(getLocalVideo(entry.videoKey)?.positionSeconds).toBe(12)
    updateLocalVideoPosition(entry.videoKey, Number.NaN)
    expect(getLocalVideo(entry.videoKey)?.positionSeconds).toBe(12)
  })

  it('forgets a file on request', () => {
    const entry = remember()
    forgetLocalVideo(entry.videoKey)
    expect(listLocalVideos()).toHaveLength(0)
    expect(getLocalVideo(entry.videoKey)).toBeNull()
  })

  it('orders most recently played first and caps the shelf', () => {
    for (let index = 0; index < 30; index += 1) remember(`clip-${index}.mp4`)
    const listed = listLocalVideos()
    expect(listed).toHaveLength(25)
    expect(listed[0]?.name).toBe('clip-29.mp4')
  })

  it('drops corrupt rows and invalid cues instead of failing', () => {
    localStorage.setItem(
      'wortschatz.localVideos.v1',
      JSON.stringify([
        { nope: true },
        {
          videoKey: 'local:ok.mp4:5:1',
          name: 'ok.mp4',
          size: 5,
          lastModified: 1,
          cues: [
            { start: 1, end: 2, text: 'Gut' },
            { start: 3, end: 2, text: 'Kaputt' },
            { start: -1, end: 2, text: 'Früh' },
            { start: 4, end: 5, text: '' },
          ],
          positionSeconds: -9,
        },
      ]),
    )
    const listed = listLocalVideos()
    expect(listed).toHaveLength(1)
    expect(listed[0]?.cues).toEqual([{ start: 1, end: 2, text: 'Gut' }])
    expect(listed[0]?.positionSeconds).toBe(0)

    localStorage.setItem('wortschatz.localVideos.v1', '{not json')
    expect(listLocalVideos()).toEqual([])
  })
})
