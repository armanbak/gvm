import { describe, expect, it } from 'vitest'
import {
  cueAtTime,
  cueContext,
  cueWindow,
  decodeSubtitleBytes,
  parsePlaylistLink,
  parseSubtitleFile,
  parseVideoLink,
  shiftCues,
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

describe('decodeSubtitleBytes', () => {
  it('decodes UTF-8 umlauts unchanged', () => {
    const bytes = new TextEncoder().encode('Grüße aus München äöüß')
    expect(decodeSubtitleBytes(bytes)).toBe('Grüße aus München äöüß')
  })

  it('falls back to Windows-1252 for Latin-1 subtitle files', () => {
    // 'Grüße äöü „Hallo“' encoded as Windows-1252 bytes (invalid UTF-8).
    const bytes = new Uint8Array([
      0x47, 0x72, 0xfc, 0xdf, 0x65, 0x20, 0xe4, 0xf6, 0xfc, 0x20, 0x84, 0x48, 0x61, 0x6c, 0x6c,
      0x6f, 0x93,
    ])
    expect(decodeSubtitleBytes(bytes)).toBe('Grüße äöü „Hallo“')
  })

  it('decodes UTF-16LE files with a byte-order mark', () => {
    const text = 'Grüße'
    const bytes = [0xff, 0xfe]
    for (const ch of text) {
      bytes.push(ch.charCodeAt(0) & 0xff, ch.charCodeAt(0) >> 8)
    }
    expect(decodeSubtitleBytes(new Uint8Array(bytes))).toBe(text)
  })

  it('keeps parsed cues readable end to end for a Latin-1 file', () => {
    const latin1 = (s: string): Uint8Array =>
      new Uint8Array([...s].map((ch) => ch.charCodeAt(0)))
    const cues = parseSubtitleFile(
      decodeSubtitleBytes(
        latin1('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nGrüße aus München'),
      ),
    )
    expect(cues).toEqual([{ start: 1, end: 3, text: 'Grüße aus München' }])
  })
})

describe('shiftCues', () => {
  it('moves every cue later by a positive offset', () => {
    expect(shiftCues(CUES, 1.5)).toEqual([
      { start: 2.5, end: 4.5, text: 'Hallo Welt' },
      { start: 5.5, end: 7.5, text: 'Ich fange morgen an' },
      { start: 8.5, end: 10.5, text: 'Gute Nacht' },
    ])
  })

  it('moves cues earlier and clamps at zero', () => {
    expect(shiftCues(CUES, -2)).toEqual([
      { start: 0, end: 1, text: 'Hallo Welt' },
      { start: 2, end: 4, text: 'Ich fange morgen an' },
      { start: 5, end: 7, text: 'Gute Nacht' },
    ])
  })

  it('drops cues that end up entirely before the start', () => {
    expect(shiftCues(CUES, -3)).toEqual([
      { start: 1, end: 3, text: 'Ich fange morgen an' },
      { start: 4, end: 6, text: 'Gute Nacht' },
    ])
  })

  it('returns the same cues untouched for a zero or invalid offset', () => {
    expect(shiftCues(CUES, 0)).toBe(CUES)
    expect(shiftCues(CUES, Number.NaN)).toBe(CUES)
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
