import { describe, expect, it } from 'vitest'
import {
  createCategory,
  createSection,
  createWord,
  get,
  json,
  post,
  sampleWord,
  signUp,
} from './helpers'

interface Entry {
  type: string
  lemma: string
  cefrLevel: string
  details: Record<string, unknown>
  meanings: {
    isMain: boolean
    persian: string
    germanExplanation: string
    examples: { de: string }[]
  }[]
  isImportant: boolean
  knownStatus: string
}

interface CommitResult {
  added: number
  replaced: number
  skipped: number
  linked: number
  categories: number
  sections: number
  sectionId?: string
  categoryId?: string
}

interface Exported {
  categories: { name: string; sections: { name: string; words: { lemma: string }[] }[] }[]
  words: { lemma: string }[]
}

function entry(lemma: string, article = 'der'): Entry {
  return {
    type: 'noun',
    lemma,
    cefrLevel: 'A1',
    details: { article, plural: `die ${lemma}e` },
    meanings: [
      {
        isMain: true,
        persian: 'یک واژه‌ی نمونه',
        germanExplanation: 'Ein Beispielwort.',
        examples: [
          { de: 'Das ist ein Beispiel.' },
          { de: 'Noch ein Beispiel.' },
        ],
      },
    ],
    isImportant: false,
    knownStatus: 'unknown',
  }
}

const commit = (cookie: string, body: unknown) => post('/api/import/commit', body, { cookie })

describe('POST /api/import/commit', () => {
  it('requires a session', async () => {
    expect((await post('/api/import/commit', { items: [] })).status).toBe(401)
  })

  it('creates the folders a file asks for and files every word', async () => {
    const cookie = await signUp('commit-happy')
    const response = await commit(cookie, {
      items: [
        { entry: entry('Teller'), choice: 'add' },
        { entry: entry('Löffel'), choice: 'add' },
      ],
      target: {
        newSectionName: 'At the table',
        newCategoryName: 'Kitchen',
        newCategoryColor: 'clay',
      },
    })

    expect(response.status).toBe(200)
    const result = await json<CommitResult>(response)
    expect(result).toMatchObject({ added: 2, skipped: 0, categories: 1, sections: 1 })

    const exported = await json<Exported>(await get('/api/export?scope=library', cookie))
    expect(exported.categories[0]).toMatchObject({ name: 'Kitchen' })
    expect(exported.categories[0]?.sections[0]?.name).toBe('At the table')
    // Exports list words alphabetically, so both spellings are checked as a set.
    expect(exported.categories[0]?.sections[0]?.words.map((w) => w.lemma).sort()).toEqual([
      'Löffel',
      'Teller',
    ])
    expect(exported.words).toEqual([])
  })

  it('links a word into the folders the file remembers', async () => {
    const cookie = await signUp('commit-placements')
    const response = await commit(cookie, {
      items: [
        {
          entry: entry('Reise'),
          choice: 'add',
          placements: [{ category: 'Travel', color: 'teal', section: 'Airport' }],
        },
      ],
    })

    const exported = await json<Exported>(await get('/api/export?scope=library', cookie))
    expect(exported.categories[0]).toMatchObject({ name: 'Travel' })
    expect(exported.categories[0]?.sections[0]?.words[0]).toMatchObject({ lemma: 'Reise' })
    expect((await json<CommitResult>(response)).categories).toBe(1)
  })

  it('counts skips, replacements and links against the existing library', async () => {
    const cookie = await signUp('commit-choices')
    const category = await createCategory(cookie, 'Travel')
    const section = await createSection(cookie, category.id, 'At the station')
    const stored = await createWord(cookie, sampleWord('Bahnhof'), [section.id])

    const response = await commit(cookie, {
      items: [
        { entry: entry('Reise'), choice: 'skip' },
        { entry: entry('Bahnhof'), choice: 'replace', existingId: stored.id },
        { entry: entry('Reise'), choice: 'linkOnly', existingId: stored.id },
      ],
    })

    expect(await json<CommitResult>(response)).toMatchObject({
      added: 0,
      replaced: 1,
      skipped: 1,
      linked: 1,
      categories: 0,
      sections: 0,
    })
    const exported = await json<Exported>(await get('/api/export?scope=library', cookie))
    expect(exported.words).toEqual([])
    expect(exported.categories[0]?.sections.flatMap((s) => s.words.map((w) => w.lemma))).toEqual([
      'Bahnhof',
    ])
  })

  it('refuses to touch a word that belongs to somebody else', async () => {
    const mine = await signUp('commit-foreign-word')
    const theirs = await signUp('commit-foreign-word-target')
    const category = await createCategory(theirs, 'Kitchen')
    const section = await createSection(theirs, category.id, 'Utensils')
    const foreign = await createWord(theirs, sampleWord('Löffel'), [section.id])

    const response = await commit(mine, {
      items: [{ entry: entry('Löffel'), choice: 'replace', existingId: foreign.id }],
    })
    expect(response.status).toBe(404)
  })

  it('refuses to file into a section that belongs to somebody else', async () => {
    const mine = await signUp('commit-foreign-section')
    const theirs = await signUp('commit-foreign-section-target')
    const category = await createCategory(theirs, 'Kitchen')
    const section = await createSection(theirs, category.id, 'Utensils')

    const response = await commit(mine, {
      items: [{ entry: entry('Teller'), choice: 'add' }],
      target: { sectionId: section.id },
    })
    expect(response.status).toBe(404)
  })

  it('rejects a body it cannot make sense of', async () => {
    const cookie = await signUp('commit-invalid')
    expect((await commit(cookie, {})).status).toBe(400)
    expect((await commit(cookie, { items: [] })).status).toBe(400)
  })

  it('refuses a body over 2 MB', async () => {
    const cookie = await signUp('commit-oversize')
    const response = await commit(cookie, {
      items: [{ entry: entry('Teller'), choice: 'add' }],
      padding: 'x'.repeat(2_000_001),
    })
    expect(response.status).toBe(413)
  })

  it('names the broken item instead of failing opaquely', async () => {
    const cookie = await signUp('commit-broken')
    const broken = { ...entry('Kaputt'), meanings: [] }
    const response = await commit(cookie, { items: [{ entry: broken, choice: 'add' }] })
    expect(response.status).toBe(400)
    const body = await json<{ error: string; issues?: { path: string; message: string }[] }>(
      response,
    )
    expect(body.issues?.[0]?.path).toMatch(/items\.0/)
  })
})

describe('GET /api/import/existing', () => {
  it('reports the keys already in the library and nobody else’s', async () => {
    const mine = await signUp('existing-mine')
    const theirs = await signUp('existing-theirs')
    await createWord(mine, sampleWord('Bahnhof'))
    await createWord(theirs, sampleWord('Löffel'))

    const response = await get('/api/import/existing', mine)
    expect(response.status).toBe(200)
    const { words } = await json<{ words: { key: string; id: string; lemma: string }[] }>(response)
    expect(words.map((word) => word.key)).toEqual(['noun|bahnhof|der'])
    expect(words.map((word) => word.lemma)).toEqual(['Bahnhof'])
  })
})

describe('POST /api/import/restore', () => {
  const backup = (lemma: string) => ({
    format: 'wortschatz-export',
    version: 1,
    exportedAt: '2026-10-01T12:00:00.000Z',
    scope: 'backup',
    categories: [
      {
        name: 'Kitchen',
        color: 'clay',
        sections: [{ name: 'Utensils', words: [entry(lemma)] }],
      },
    ],
    words: [],
  })

  it('replaces the whole library with the file', async () => {
    const cookie = await signUp('restore-replace')
    const category = await createCategory(cookie, 'Travel')
    const section = await createSection(cookie, category.id, 'At the station')
    await createWord(cookie, sampleWord('Bahnhof'), [section.id])

    const response = await post('/api/import/restore', { backup: backup('Löffel') }, { cookie })
    expect(response.status).toBe(200)
    expect(await json<CommitResult>(response)).toMatchObject({
      added: 1,
      categories: 1,
      sections: 1,
    })

    const exported = await json<Exported>(await get('/api/export?scope=library', cookie))
    expect(exported.categories.map((c) => c.name)).toEqual(['Kitchen'])
    expect(exported.categories[0]?.sections[0]?.words.map((w) => w.lemma)).toEqual(['Löffel'])
  })
})
