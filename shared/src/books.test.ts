import { describe, expect, it } from 'vitest'
import {
  FREE_BOOKS,
  bookHighlightInputSchema,
  countWords,
  gutenbergBookKey,
  gutenbergIdFromKey,
  importBookSchema,
  isBookKey,
  parseGutenbergRef,
  splitParagraphs,
} from './books'

describe('parseGutenbergRef', () => {
  it('accepts a bare id', () => {
    expect(parseGutenbergRef('  22367 ')).toBe(22367)
  })

  it('accepts common Gutenberg links', () => {
    expect(parseGutenbergRef('https://www.gutenberg.org/ebooks/22367')).toBe(22367)
    expect(parseGutenbergRef('https://www.gutenberg.org/cache/epub/5323/pg5323.txt')).toBe(5323)
    expect(parseGutenbergRef('https://www.gutenberg.org/files/7205/7205-0.txt')).toBe(7205)
    expect(parseGutenbergRef('pg69327.txt')).toBe(69327)
  })

  it('rejects invalid refs and id zero', () => {
    expect(parseGutenbergRef('')).toBeNull()
    expect(parseGutenbergRef('0')).toBeNull()
    expect(parseGutenbergRef('kafka')).toBeNull()
    expect(parseGutenbergRef('https://example.com/ebooks/22367')).toBe(22367)
    expect(parseGutenbergRef('https://example.com/book')).toBeNull()
  })
})

describe('book keys', () => {
  it('round-trips a Gutenberg key', () => {
    expect(gutenbergBookKey(22367)).toBe('gutenberg-22367')
    expect(gutenbergIdFromKey('gutenberg-22367')).toBe(22367)
    expect(gutenbergIdFromKey('upload-01HZ')).toBeNull()
    expect(isBookKey('gutenberg-22367')).toBe(true)
    expect(isBookKey('upload-01ARZ3NDEKTSV4RRFFQ69G5FAV')).toBe(true)
    expect(isBookKey('upload-nope')).toBe(false)
  })

  it('keeps the catalogue ids unique', () => {
    const keys = FREE_BOOKS.map((book) => book.bookKey)
    expect(new Set(keys).size).toBe(keys.length)
    expect(FREE_BOOKS.every((book) => isBookKey(book.bookKey))).toBe(true)
  })
})

describe('text helpers', () => {
  it('counts words across scripts', () => {
    expect(countWords('Der Käfer ist groß.')).toBe(4)
    expect(countWords('   ')).toBe(0)
  })

  it('splits paragraphs and drops empty blocks', () => {
    expect(splitParagraphs('Erster Absatz.\r\n\r\n\r\nZweiter Absatz.\n\n')).toEqual([
      'Erster Absatz.',
      'Zweiter Absatz.',
    ])
  })
})

describe('import schemas', () => {
  it('trims the title and defaults the author', () => {
    expect(importBookSchema.parse({ title: '  Mein Text ', text: 'Hallo' })).toEqual({
      title: 'Mein Text',
      author: '',
      text: 'Hallo',
    })
  })

  it('rejects a highlight that ends before it starts', () => {
    expect(
      bookHighlightInputSchema.safeParse({
        chapterIndex: 0,
        paragraphIndex: 0,
        start: 5,
        end: 5,
        text: 'x',
      }).success,
    ).toBe(false)
  })
})
