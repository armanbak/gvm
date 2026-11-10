import { describe, expect, it } from 'vitest'
import type { BookHighlight } from '@wortschatz/shared'
import {
  DEFAULT_READER_PREFS,
  parseReaderPrefs,
  progressPercent,
  segmentParagraph,
} from './readingUtils'

function highlight(start: number, end: number, id = 'h1'): BookHighlight {
  return {
    id,
    bookKey: 'gutenberg-1',
    chapterIndex: 0,
    paragraphIndex: 0,
    start,
    end,
    text: 'x',
    color: 'yellow',
    note: null,
    createdAt: '',
    updatedAt: '',
  }
}

describe('parseReaderPrefs', () => {
  it('falls back field by field for a broken value', () => {
    expect(parseReaderPrefs({ fontSize: 999, lineHeight: 'high', fontFamily: 'comic' })).toEqual({
      ...DEFAULT_READER_PREFS,
      fontSize: 30,
    })
  })

  it('keeps valid preferences', () => {
    expect(
      parseReaderPrefs({ fontSize: 22, lineHeight: 1.9, fontFamily: 'sans', justify: true }),
    ).toEqual({ fontSize: 22, lineHeight: 1.9, fontFamily: 'sans', justify: true })
  })
})

describe('progressPercent', () => {
  it('is 0 without progress', () => {
    expect(progressPercent({ chapterCount: 10, progress: null })).toBe(0)
  })

  it('counts the chapter plus its scroll share', () => {
    expect(
      progressPercent({ chapterCount: 4, progress: { chapterIndex: 1, scrollRatio: 0.5 } }),
    ).toBe(38)
  })

  it('never exceeds 100', () => {
    expect(
      progressPercent({ chapterCount: 2, progress: { chapterIndex: 1, scrollRatio: 4 } }),
    ).toBe(100)
  })
})

describe('segmentParagraph', () => {
  it('splits around one highlight', () => {
    expect(segmentParagraph('Der Käfer', [highlight(4, 9)])).toEqual([
      { text: 'Der ', highlight: null },
      { text: 'Käfer', highlight: highlight(4, 9) },
    ])
  })

  it('clips overlapping highlights instead of duplicating text', () => {
    const segments = segmentParagraph('abcdef', [highlight(0, 4, 'a'), highlight(2, 6, 'b')])
    expect(segments.map((segment) => segment.text).join('')).toBe('abcdef')
    expect(segments.map((segment) => segment.highlight?.id ?? null)).toEqual(['a', 'b'])
  })

  it('ignores ranges past the paragraph end', () => {
    expect(segmentParagraph('abc', [highlight(50, 60)])).toEqual([
      { text: 'abc', highlight: null },
    ])
  })
})
