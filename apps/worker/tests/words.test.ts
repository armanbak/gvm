import { describe, expect, it } from 'vitest'
import {
  createCategory,
  createSection,
  createWord,
  del,
  get,
  json,
  post,
  put,
  sampleWord,
  signUp,
} from './helpers'

interface Stored {
  id: string
  lemma: string
  type: string
  isImportant: boolean
  knownStatus: string
  sectionIds: string[]
  categoryIds: string[]
  meanings: { isMain: boolean; examples: unknown[] }[]
}
interface Page {
  words: Stored[]
  nextCursor: string | null
}

const wordAt = async (path: string, cookie: string) =>
  json<{ word: Stored }>(await get(path, cookie))
const listAt = async (path: string, cookie: string) => json<Page>(await get(path, cookie))

const verbDetails = {
  mainVerb: 'gehen',
  praeteritum: 'ging',
  partizipPerfekt: 'gegangen',
  auxiliary: 'sein',
  isReflexive: false,
  reflexiveCase: null,
  isSeparable: false,
}

describe('word creation', () => {
  it('stores meanings, examples and the section link', async () => {
    const cookie = await signUp('Writer')
    const category = await createCategory(cookie, 'Alltag')
    const section = await createSection(cookie, category.id, 'Begriffe')
    const created = await createWord(cookie, sampleWord('der Bahnhof'), [section.id])

    expect(created.sectionIds).toEqual([section.id])
    const stored = await wordAt(`/api/words/${created.id}`, cookie)
    expect(stored.word.lemma).toBe('Bahnhof')
    expect(stored.word.meanings).toHaveLength(1)
    expect(stored.word.meanings[0]!.examples).toHaveLength(2)
    expect(stored.word.meanings[0]!.isMain).toBe(true)
  })

  it('rejects two main meanings, verb details on a noun and one example', async () => {
    const cookie = await signUp('Validator')

    const twoMain = sampleWord('der Hund')
    twoMain.meanings.push({ ...twoMain.meanings[0]!, isMain: true })
    expect((await post('/api/words', { word: twoMain }, { cookie })).status).toBe(400)

    const wrongDetails = sampleWord('gehen', { type: 'verb' })
    expect((await post('/api/words', { word: wrongDetails }, { cookie })).status).toBe(400)

    const thin = sampleWord('das Buch')
    thin.meanings[0]!.examples.pop()
    expect((await post('/api/words', { word: thin }, { cookie })).status).toBe(400)
  })

  it('files a word directly into a category without a section', async () => {
    const cookie = await signUp('CategoryFile')
    const category = await createCategory(cookie, 'Alltag')
    const created = await createWord(cookie, sampleWord('der Schlüssel'), [], [category.id])

    expect(created.sectionIds).toEqual([])
    expect(created.categoryIds).toEqual([category.id])

    const stored = await wordAt(`/api/words/${created.id}`, cookie)
    expect(stored.word.categoryIds).toEqual([category.id])
    const listed = await listAt(`/api/words?categoryId=${category.id}`, cookie)
    expect(listed.words.map((word) => word.lemma)).toEqual(['Schlüssel'])
  })

  it('lists section-derived and directly filed words together in a category', async () => {
    const cookie = await signUp('CategoryUnion')
    const category = await createCategory(cookie, 'Alltag')
    const section = await createSection(cookie, category.id, 'Begriffe')
    const inSection = await createWord(cookie, sampleWord('der Bahnhof'), [section.id])
    const direct = await createWord(cookie, sampleWord('die Tasche'), [], [category.id])

    const listed = await listAt(`/api/words?categoryId=${category.id}`, cookie)
    expect(listed.words.map((word) => word.id).sort()).toEqual(
      [inSection.id, direct.id].sort(),
    )
  })

  it('refuses a category the user does not own', async () => {
    const cookie = await signUp('ForeignCategory')
    const stranger = await signUp('StrangerCategory')
    const theirs = await createCategory(stranger, 'NichtMeins')

    const res = await post(
      '/api/words',
      { word: sampleWord('der Fremd'), categoryIds: [theirs.id] },
      { cookie },
    )
    expect(res.status).toBe(404)
  })

  it('refuses a section the user does not own', async () => {
    const cookie = await signUp('ForeignLink')
    const stranger = await signUp('StrangerSection')
    const theirs = await createCategory(stranger, 'NichtMeins')
    const theirSection = await createSection(stranger, theirs.id, 'Fremd')

    const res = await post(
      '/api/words',
      { word: sampleWord('der Fremd'), sectionIds: [theirSection.id] },
      { cookie },
    )
    expect(res.status).toBe(404)
  })
})

describe('library list', () => {
  async function seed() {
    const cookie = await signUp('Librarian')
    const words = {
      important: await createWord(
        cookie,
        sampleWord('der Bahnhof', { isImportant: true, cefrLevel: 'A1' }),
      ),
      die: await createWord(
        cookie,
        sampleWord('die Tasche', {
          cefrLevel: 'B1',
          details: { article: 'die', plural: 'die Taschen' },
        }),
      ),
      verb: await createWord(
        cookie,
        sampleWord('gehen', { type: 'verb', cefrLevel: 'A2', details: verbDetails }),
      ),
      multi: await createWord(cookie, {
        ...sampleWord('die Nacht', {
          details: { article: 'die', plural: 'die Nächte' },
        }),
        meanings: [
          ...sampleWord('die Nacht').meanings,
          { ...sampleWord('die Nacht').meanings[0]!, isMain: false, persian: 'شب' },
        ],
      }),
    }
    return { cookie, words }
  }

  it('filters by type, article, importance, CEFR and multi-meaning', async () => {
    const { cookie, words } = await seed()

    const verbs = await listAt('/api/words?type=verb', cookie)
    expect(verbs.words.map((w) => w.lemma)).toEqual(['gehen'])

    const feminine = await listAt('/api/words?article=die', cookie)
    expect(feminine.words.map((w) => w.lemma).sort()).toEqual(['Nacht', 'Tasche'])

    const starred = await listAt('/api/words?important=1', cookie)
    expect(starred.words.map((w) => w.lemma)).toEqual(['Bahnhof'])

    const a2 = await listAt('/api/words?cefr=A2', cookie)
    expect(a2.words.map((w) => w.lemma)).toEqual(['gehen'])

    const both = await listAt('/api/words?type=noun&important=1', cookie)
    expect(both.words.map((w) => w.lemma)).toEqual(['Bahnhof'])

    const multi = await listAt('/api/words?multi=1', cookie)
    expect(multi.words.map((w) => w.lemma)).toEqual(['Nacht'])
    expect(words.multi.meanings).toHaveLength(2)
  })

  it('paginates with a cursor', async () => {
    const { cookie } = await seed()
    const first = await listAt('/api/words?limit=3', cookie)
    expect(first.words).toHaveLength(3)
    expect(first.nextCursor).toBe('3')

    const second = await listAt('/api/words?limit=3&cursor=3', cookie)
    expect(second.words).toHaveLength(1)
    expect(second.nextCursor).toBeNull()

    const truncated = await listAt('/api/words?limit=2', cookie)
    expect(truncated.words).toHaveLength(2)
    expect(truncated.nextCursor).toBe('2')
  })

  it('searches titles only, prefix-first', async () => {
    const { cookie } = await seed()

    const prefix = await listAt('/api/words?q=bahnh', cookie)
    expect(prefix.words.map((w) => w.lemma)).toEqual(['Bahnhof'])

    const german = await listAt('/api/words?q=tasche', cookie)
    expect(german.words.map((w) => w.lemma)).toEqual(['Tasche'])

    // Persian meanings, German explanations and examples never match.
    expect((await listAt('/api/words?q=نمونه', cookie)).words).toHaveLength(0)
    expect((await listAt('/api/words?q=beispiel', cookie)).words).toHaveLength(0)

    expect((await listAt('/api/words?q=zzzzz', cookie)).words).toHaveLength(0)
    expect((await listAt('/api/words?q=%2a%2a%2a', cookie)).words).toHaveLength(0)
  })
})

describe('word updates and deletion', () => {
  it('rewrites meanings and reindexes the search row', async () => {
    const cookie = await signUp('Editor')
    const created = await createWord(cookie, sampleWord('der Apfel'))

    const rewritten = sampleWord('die Gabel', {
      type: 'noun',
      details: { article: 'die', plural: 'die Gabeln' },
    })
    rewritten.meanings.push({ ...rewritten.meanings[0]!, isMain: false, persian: 'چنگال‌ها' })

    const response = await put(`/api/words/${created.id}`, rewritten, { cookie })
    expect(response.status).toBe(200)

    const stored = await wordAt(`/api/words/${created.id}`, cookie)
    expect(stored.word.lemma).toBe('Gabel')
    expect(stored.word.meanings).toHaveLength(2)
    expect(stored.word.meanings.filter((m) => m.isMain)).toHaveLength(1)

    expect((await listAt('/api/words?q=apfel', cookie)).words).toHaveLength(0)
    expect((await listAt('/api/words?q=gabel', cookie)).words.map((w) => w.lemma)).toEqual([
      'Gabel',
    ])
  })

  it('drops the word and its search row on delete', async () => {
    const cookie = await signUp('Deleter')
    const created = await createWord(cookie, sampleWord('der Loffel'))
    expect((await listAt('/api/words?q=loffel', cookie)).words).toHaveLength(1)

    expect((await del(`/api/words/${created.id}`, undefined, { cookie })).status).toBe(200)
    expect((await get(`/api/words/${created.id}`, cookie)).status).toBe(404)
    expect((await listAt('/api/words?q=loffel', cookie)).words).toHaveLength(0)
    expect((await del(`/api/words/${created.id}`, undefined, { cookie })).status).toBe(404)
  })

  it('hydrates a full 200-limit page in one section', async () => {
    const cookie = await signUp('BulkReader')
    const category = await createCategory(cookie, 'Viel')
    const section = await createSection(cookie, category.id, 'Alles')
    const count = 60
    const ids: string[] = []
    for (let i = 0; i < count; i += 1) {
      const created = await createWord(cookie, sampleWord(`Wort${i}Lang`), [section.id])
      ids.push(created.id)
    }

    // A Learn/Quiz-style first page (limit 200) must hydrate every word with
    // its meanings, examples and links — chunked so no single IN (...) query
    // exceeds the D1 bound-parameter ceiling.
    const full = await listAt(`/api/words?limit=200&sectionId=${section.id}`, cookie)
    expect(full.words).toHaveLength(count)
    expect(full.nextCursor).toBeNull()
    expect(full.words[0]!.meanings[0]!.examples).toHaveLength(2)

    // Bulk flag over the same id set must work chunked too.
    const flagged = await post(
      '/api/words/actions',
      { action: 'markKnown', wordIds: ids },
      { cookie },
    )
    expect(flagged.status).toBe(200)
    const known = await listAt(`/api/words?limit=200&sectionId=${section.id}&known=known`, cookie)
    expect(known.words).toHaveLength(count)
  }, 60000)
})
