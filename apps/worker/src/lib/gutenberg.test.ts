import { describe, expect, it } from 'vitest'
import { cleanGutenbergText, splitBookIntoChapters } from './gutenberg'

const RAW = `\uFEFFThe Project Gutenberg eBook of Testbuch

Title: Testbuch
Author: Max Mustermann

*** START OF THE PROJECT GUTENBERG EBOOK TESTBUCH ***

Kapitel 1

Es war einmal ein kleiner Text, der gelesen werden wollte. Er hatte viele Wörter und noch mehr Sätze. Manchmal war er lustig, manchmal traurig, aber immer gut verständlich und mit klaren Bildern.

Kapitel 2

Dann kam das zweite Kapitel. Es war genauso lang wie das erste und endete mit einem Punkt. Auch hier gab es Figuren, Dialoge und kleine Überraschungen, die den Leser bei der Stange hielten.

*** END OF THE PROJECT GUTENBERG EBOOK TESTBUCH ***

Updated editions will replace the previous one.
`

describe('cleanGutenbergText', () => {
  it('reads title and author and strips the boilerplate', () => {
    const parsed = cleanGutenbergText(RAW)
    expect(parsed.title).toBe('Testbuch')
    expect(parsed.author).toBe('Max Mustermann')
    expect(parsed.text).toContain('Es war einmal')
    expect(parsed.text).not.toContain('START OF')
    expect(parsed.text).not.toContain('Updated editions')
  })
})

describe('splitBookIntoChapters', () => {
  it('splits on German chapter headings', () => {
    const chapters = splitBookIntoChapters(cleanGutenbergText(RAW).text)
    expect(chapters).toHaveLength(2)
    expect(chapters[0]?.title).toBe('Kapitel 1')
    expect(chapters[1]?.text).toContain('zweite Kapitel')
  })

  it('returns no chapters for an empty text', () => {
    expect(splitBookIntoChapters('   ')).toEqual([])
  })

  it('recognises ordinals beyond twelve and keeps prose starting with Teil', () => {
    const filler =
      'Und sie wird noch lange erzählt, weil jede Figur ihre eigene Stimme hat und jeder Satz ein wenig mehr von der Geschichte zeigt.'
    const text = [
      'Dreizehntes Kapitel',
      `Teil dieser Geschichte ist wahr\n${filler}`,
      'Vierzehntes Kapitel',
      `Buch dieser Art ist gut\n${filler}`,
    ].join('\n\n')
    const chapters = splitBookIntoChapters(text)
    expect(chapters.map((chapter) => chapter.title)).toEqual([
      'Dreizehntes Kapitel',
      'Vierzehntes Kapitel',
    ])
    expect(chapters[0]?.text).toContain('Teil dieser Geschichte')
    expect(chapters[1]?.text).toContain('Buch dieser Art')
  })
})
