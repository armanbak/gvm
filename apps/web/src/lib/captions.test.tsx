import { describe, expect, it } from 'vitest'
import {
  cueAtTime,
  cueContext,
  cueWindow,
  parsePlaylistLink,
  parseSubtitleFile,
  parseVideoLink,
} from './captions'

const CUES = [
  { start: 1, end: 3, text: 'Hallo Welt' },
  { start: 4, end: 6, text: 'Ich fange morgen an' },
  { start: 7, end: 9, text: 'Gute Nacht' },
]

describe('parseVideoLink', () => {
  it('reads video ids from watch, share, shorts and embed urls', () => {
    expect(parseVideoLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({
      kind: 'video',
      videoId: 'dQw4w9WgXcQ',
    })
    expect(parseVideoLink('https://youtu.be/dQw4w9WgXcQ')).toEqual({
      kind: 'video',
      videoId: 'dQw4w9WgXcQ',
    })
    expect(parseVideoLink('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toEqual({
      kind: 'video',
      videoId: 'dQw4w9WgXcQ',
    })
    expect(parseVideoLink('dQw4w9WgXcQ')).toEqual({ kind: 'video', videoId: 'dQw4w9WgXcQ' })
  })

  it('reads playlist ids and rejects the rest', () => {
    expect(
      parseVideoLink('https://www.youtube.com/playlist?list=PL1234567890abcdef'),
    ).toEqual({ kind: 'playlist', playlistId: 'PL1234567890abcdef' })
    expect(parseVideoLink('')).toEqual({ kind: 'none' })
    expect(parseVideoLink('just some words')).toEqual({ kind: 'none' })
  })
})

describe('parsePlaylistLink', () => {
  it('prefers the list parameter when a watch url contains both ids', () => {
    expect(
      parsePlaylistLink(
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1234567890abcdef',
      ),
    ).toBe('PL1234567890abcdef')
  })

  it('accepts bare playlist ids and rejects videos', () => {
    expect(parsePlaylistLink('PL1234567890abcdef')).toBe('PL1234567890abcdef')
    expect(parsePlaylistLink('dQw4w9WgXcQ')).toBeNull()
    expect(parsePlaylistLink('')).toBeNull()
  })
})

describe('parseSubtitleFile', () => {
  it('parses WebVTT with tag stripping', () => {
    const cues = parseSubtitleFile(
      'WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHallo <b>Welt</b>\n\n00:00:04,500 --> 00:00:06.000\nZweite Zeile',
    )
    expect(cues).toEqual([
      { start: 1, end: 3, text: 'Hallo Welt' },
      { start: 4.5, end: 6, text: 'Zweite Zeile' },
    ])
  })

  it('ignores WebVTT cue settings after the timestamps', () => {
    // YouTube auto-caption files carry align/position/line settings; they are
    // not part of the time and must not make the cue unparsable.
    const cues = parseSubtitleFile(
      'WEBVTT\n\n00:00:01.000 --> 00:00:02.000 align:start position:0%\nHallo\n\n00:00:03.000 --> 00:00:04.000 line:90%\nWelt',
    )
    expect(cues).toEqual([
      { start: 1, end: 2, text: 'Hallo' },
      { start: 3, end: 4, text: 'Welt' },
    ])
  })

  it('parses SubRip with numeric counters', () => {
    const cues = parseSubtitleFile(
      '1\n00:00:01,000 --> 00:00:03,000\nHallo Welt\n\n2\n00:00:04,000 --> 00:00:06,000\nTschüss',
    )
    expect(cues).toEqual([
      { start: 1, end: 3, text: 'Hallo Welt' },
      { start: 4, end: 6, text: 'Tschüss' },
    ])
  })

  it('rejects empty files and non-subtitle text', () => {
    expect(() => parseSubtitleFile('   ')).toThrow('empty')
    expect(() => parseSubtitleFile('Hello, this is prose.')).toThrow('No subtitles found')
  })
})

describe('cue helpers', () => {
  it('finds the cue covering a time', () => {
    expect(cueAtTime(CUES, 2)).toBe(0)
    expect(cueAtTime(CUES, 3.5)).toBe(-1)
    expect(cueAtTime(CUES, 8)).toBe(2)
  })

  it('returns the last N cues around the time', () => {
    expect(cueWindow(CUES, 8, 2)).toEqual([1, 2])
    expect(cueWindow(CUES, 2, 3)).toEqual([0])
    expect(cueWindow(CUES, 0.5, 2)).toEqual([0, 1])
  })

  it('builds a lookup context from neighbouring cues', () => {
    expect(cueContext(CUES, 1)).toBe('Hallo Welt Ich fange morgen an Gute Nacht')
  })

  it('spans sentences split across more than three lines', () => {
    const cues = [
      { start: 1, end: 2, text: 'Weil ich' },
      { start: 3, end: 4, text: 'gestern so spät' },
      { start: 5, end: 6, text: 'mit dem Training' },
      { start: 7, end: 8, text: 'angefangen habe' },
      { start: 9, end: 10, text: 'bin ich müde' },
    ]
    expect(cueContext(cues, 2)).toBe(
      'Weil ich gestern so spät mit dem Training angefangen habe bin ich müde',
    )
  })
})
