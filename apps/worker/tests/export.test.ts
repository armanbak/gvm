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

interface Wrapper {
  format: string
  version: number
  exportedAt: string
  scope: string
  settings?: { theme: string }
  categories: {
    name: string
    color: string
    sections: { name: string; words: { id?: string; lemma: string; type: string }[] }[]
  }[]
  words: { id?: string; lemma: string }[]
}

/** Restored words get fresh ids, so compare the tree without that file identity. */
function withoutEntryIds(wrapper: Wrapper): Wrapper {
  const strip = <T extends { id?: string }>(entry: T) => {
    const { id: _id, ...rest } = entry
    return rest as T
  }
  return {
    ...wrapper,
    categories: wrapper.categories.map((category) => ({
      ...category,
      sections: category.sections.map((section) => ({
        ...section,
        words: section.words.map(strip),
      })),
    })),
    words: wrapper.words.map(strip),
  }
}

const exportAt = async (query: string, cookie?: string) =>
  json<Wrapper>(await get(`/api/export${query}`, cookie))

/** Two accounts, each with a category, a section and one word of its own. */
async function twoAccounts(prefix: string) {
  const alice = await signUp(`${prefix}-alice`)
  const aliceCategory = await createCategory(alice, 'Travel', 'teal')
  const aliceSection = await createSection(alice, aliceCategory.id, 'At the station')
  const aliceWord = await createWord(alice, sampleWord('Bahnhof'), [aliceSection.id])

  const bob = await signUp(`${prefix}-bob`)
  const bobCategory = await createCategory(bob, 'Kitchen', 'clay')
  const bobSection = await createSection(bob, bobCategory.id, 'Utensils')
  const bobWord = await createWord(bob, sampleWord('Löffel'), [bobSection.id])

  return { alice, aliceSection, aliceWord, bob, bobSection, bobWord }
}

describe('GET /api/export', () => {
  it('requires a session', async () => {
    expect((await get('/api/export?scope=library')).status).toBe(401)
  })

  it('rejects a scope that does not say what it wants', async () => {
    const cookie = await signUp('export-badquery')
    const response = await get('/api/export?scope=section', cookie)
    expect(response.status).toBe(400)
  })

  it('nests the whole library and carries the settings', async () => {
    const { alice } = await twoAccounts('export-lib')
    const wrapper = await exportAt('?scope=library', alice)

    expect(wrapper.format).toBe('wortschatz-export')
    expect(wrapper.version).toBe(1)
    expect(wrapper.scope).toBe('backup')
    expect(wrapper.settings?.theme).toBeDefined()
    expect(wrapper.categories[0]).toMatchObject({ name: 'Travel', color: 'teal' })
    expect(wrapper.categories[0]?.sections[0]?.name).toBe('At the station')
    expect(wrapper.categories[0]?.sections[0]?.words[0]).toMatchObject({
      lemma: 'Bahnhof',
      type: 'noun',
      isImportant: false,
      knownStatus: 'unknown',
    })
    expect(wrapper.words).toEqual([])
  })

  it('exports one section without its settings', async () => {
    const { alice, aliceSection } = await twoAccounts('export-section')
    const wrapper = await exportAt(`?scope=section&id=${aliceSection.id}`, alice)

    expect(wrapper.scope).toBe('backup')
    expect(wrapper.settings).toBeUndefined()
    expect(wrapper.categories.flatMap((c) => c.sections.flatMap((s) => s.words))).toHaveLength(1)
  })

  it('exports a selection and leaves out ids that belong to someone else', async () => {
    const { alice, aliceWord, bobWord } = await twoAccounts('export-selection')
    const wrapper = await exportAt(`?scope=selection&ids=${aliceWord.id},${bobWord.id}`, alice)

    expect(wrapper.scope).toBe('selection')
    expect(wrapper.settings).toBeUndefined()
    const exported = wrapper.categories.flatMap((c) => c.sections.flatMap((s) => s.words))
    expect(exported.map((entry) => entry.lemma)).toEqual(['Bahnhof'])
  })

  it('never leaks another profile’s words into a library export', async () => {
    const { alice, bob } = await twoAccounts('export-isolation')
    const mine = await exportAt('?scope=library', alice)
    const theirs = await exportAt('?scope=library', bob)
    const lemmas = (wrapper: Wrapper) =>
      wrapper.categories.flatMap((c) => c.sections.flatMap((s) => s.words.map((w) => w.lemma)))

    expect(lemmas(mine)).toEqual(['Bahnhof'])
    expect(lemmas(theirs)).toEqual(['Löffel'])
  })

  it('files a word with no section at the top level', async () => {
    const cookie = await signUp('export-unfiled')
    await createWord(cookie, sampleWord('Fade'))
    const wrapper = await exportAt('?scope=library', cookie)

    expect(wrapper.words.map((entry) => entry.lemma)).toEqual(['Fade'])
    expect(wrapper.categories).toEqual([])
  })

  it('restores the whole tree on another profile exactly', async () => {
    const source = await signUp('export-roundtrip-source')
    const travel = await createCategory(source, 'Travel', 'teal')
    const station = await createSection(source, travel.id, 'At the station')
    await createWord(source, sampleWord('Bahnhof'), [station.id])
    const kitchen = await createCategory(source, 'Kitchen', 'clay')
    const utensils = await createSection(source, kitchen.id, 'Utensils')
    await createWord(source, sampleWord('Löffel'), [utensils.id])
    const backup = await exportAt('?scope=library', source)

    const target = await signUp('export-roundtrip-target')
    const restored = await post('/api/import/restore', { backup }, { cookie: target })
    expect(restored.status).toBe(200)
    expect(await json<{ added: number; categories: number; sections: number }>(restored)).toMatchObject({
      added: 2,
      categories: 2,
      sections: 2,
    })

    // Only the file identity and timestamp differ: the tree comes back identical.
    const revived = await exportAt('?scope=library', target)
    expect(revived.scope).toBe('backup')
    expect(withoutEntryIds(revived).categories).toEqual(withoutEntryIds(backup).categories)
    expect(withoutEntryIds(revived).words).toEqual(withoutEntryIds(backup).words)
  })

  it('restores two identical rows that share a lemma', async () => {
    const source = await signUp('export-duplicate-source')
    const travel = await createCategory(source, 'Travel', 'teal')
    const station = await createSection(source, travel.id, 'At the station')
    // Identical content: only the stored id can keep these two rows apart.
    await createWord(source, sampleWord('Bank'), [station.id])
    await createWord(source, sampleWord('Bank'), [station.id])
    const backup = await exportAt('?scope=library', source)
    expect(backup.categories[0]?.sections[0]?.words).toHaveLength(2)

    const target = await signUp('export-duplicate-target')
    const restored = await post('/api/import/restore', { backup }, { cookie: target })
    expect(await json<{ added: number }>(restored)).toMatchObject({ added: 2 })

    const revived = await exportAt('?scope=library', target)
    expect(revived.categories[0]?.sections[0]?.words).toHaveLength(2)
  })

  it('restores a word filed in two sections as one word with both links', async () => {
    const source = await signUp('export-multi-source')
    const travel = await createCategory(source, 'Travel', 'teal')
    const station = await createSection(source, travel.id, 'At the station')
    const verbs = await createSection(source, travel.id, 'Verbs')
    await createWord(source, sampleWord('warten'), [station.id, verbs.id])
    const backup = await exportAt('?scope=library', source)

    // The file mentions the word in both sections, but it is still one word.
    expect(backup.categories[0]?.sections.map((section) => section.words.length)).toEqual([1, 1])

    const target = await signUp('export-multi-target')
    const restored = await post('/api/import/restore', { backup }, { cookie: target })
    expect(await json<{ added: number }>(restored)).toMatchObject({ added: 1 })

    const revived = await exportAt('?scope=library', target)
    expect(revived.categories[0]?.sections.map((section) => section.words.length)).toEqual([1, 1])
  })
})
