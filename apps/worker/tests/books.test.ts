import { describe, expect, it } from 'vitest'
import { del, get, json, post, put, signUp } from './helpers'

const LONG = 'Dies ist ein längerer Satz mit genug Wörtern, damit das Kapitel nicht als Rauschen gilt und wirklich gelesen werden kann. '.repeat(2)

function sampleBookText(): string {
  return `Kapitel 1

${LONG}

Kapitel 2

${LONG}`
}

describe('reading room', () => {
  it('rejects unauthenticated access', async () => {
    expect((await get('/api/books')).status).toBe(401)
  })

  it('imports an upload, serves chapters and keeps progress and highlights', async () => {
    const cookie = await signUp('Leserin')

    const imported = await post(
      '/api/books/import',
      { title: 'Mein Text', author: 'Ich', level: 'B1', text: sampleBookText() },
      { cookie },
    )
    expect(imported.status).toBe(201)
    const { book } = await json<{
      book: { bookKey: string; chapterCount: number; title: string }
    }>(imported)
    expect(book.bookKey.startsWith('upload-')).toBe(true)
    expect(book.chapterCount).toBe(2)

    const detail = await json<{
      book: { title: string }
      chapters: { index: number; title: string }[]
      highlights: unknown[]
    }>(await get(`/api/books/${book.bookKey}`, cookie))
    expect(detail.book.title).toBe('Mein Text')
    expect(detail.chapters).toHaveLength(2)

    const chapter = await json<{ chapter: { text: string; index: number } }>(
      await get(`/api/books/${book.bookKey}/chapters/1`, cookie),
    )
    expect(chapter.chapter.text).toContain('längerer Satz')
    expect(chapter.chapter.index).toBe(1)

    const progress = await put(
      `/api/books/${book.bookKey}/progress`,
      { chapterIndex: 1, paragraphIndex: 0, scrollRatio: 0.4 },
      { cookie },
    )
    expect(progress.status).toBe(200)

    const created = await post(
      `/api/books/${book.bookKey}/highlights`,
      {
        chapterIndex: 1,
        paragraphIndex: 0,
        start: 0,
        end: 4,
        text: 'Dies',
        color: 'green',
      },
      { cookie },
    )
    expect(created.status).toBe(201)
    const { highlight } = await json<{ highlight: { id: string; color: string } }>(created)
    expect(highlight.color).toBe('green')

    const updated = await put(
      `/api/books/highlights/${highlight.id}`,
      { note: 'Wichtiger Anfang' },
      { cookie },
    )
    expect(updated.status).toBe(200)

    const after = await json<{ highlights: { note: string | null }[] }>(
      await get(`/api/books/${book.bookKey}`, cookie),
    )
    expect(after.highlights[0]?.note).toBe('Wichtiger Anfang')

    expect((await del(`/api/books/highlights/${highlight.id}`, undefined, { cookie })).status).toBe(
      200,
    )
    expect((await del(`/api/books/${book.bookKey}`, undefined, { cookie })).status).toBe(200)
    expect((await get(`/api/books/${book.bookKey}`, cookie)).status).toBe(404)
  })

  it('keeps uploaded books private', async () => {
    const owner = await signUp('Eigentümerin')
    const imported = await post(
      '/api/books/import',
      { title: 'Privat', text: sampleBookText() },
      { cookie: owner },
    )
    const { book } = await json<{ book: { bookKey: string } }>(imported)

    const stranger = await signUp('Fremde')
    expect((await get(`/api/books/${book.bookKey}`, stranger)).status).toBe(404)
    expect((await get(`/api/books/${book.bookKey}/chapters/0`, stranger)).status).toBe(404)
    expect(
      (
        await post(
          `/api/books/${book.bookKey}/highlights`,
          { chapterIndex: 0, paragraphIndex: 0, start: 0, end: 2, text: 'Di' },
          { cookie: stranger },
        )
      ).status,
    ).toBe(404)
  })
})
