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

interface Category {
  id: string
  name: string
  color: string
  sortOrder: number
}
interface Section {
  id: string
  categoryId: string
  name: string
}
interface List<T> {
  categories?: T[]
  sections?: T[]
}

describe('categories', () => {
  it('creates, orders, updates and deletes categories', async () => {
    const cookie = await signUp('CatalogOwner')
    const first = await createCategory(cookie, 'Reise', 'teal')
    const second = await createCategory(cookie, 'Essen', 'sand')
    expect(second.id).not.toBe(first.id)

    const listed = await json<List<Category>>(await get('/api/categories', cookie))
    expect(listed.categories?.map((c) => c.name)).toEqual(['Reise', 'Essen'])
    expect(listed.categories![1]!.sortOrder).toBeGreaterThan(listed.categories![0]!.sortOrder)

    const updated = await json<{ category: Category }>(
      await put(`/api/categories/${first.id}`, { name: 'Urlaub', color: 'plum' }, { cookie }),
    )
    expect(updated.category.name).toBe('Urlaub')
    expect(updated.category.color).toBe('plum')
    expect(updated.category.id).toBe(first.id)

    expect((await del(`/api/categories/${first.id}`, undefined, { cookie })).status).toBe(200)
    const after = await json<List<Category>>(await get('/api/categories', cookie))
    expect(after.categories?.map((c) => c.name)).toEqual(['Essen'])
  })

  it('rejects an unknown colour and an empty name', async () => {
    const cookie = await signUp('PickColor')
    const badColor = await post('/api/categories', { name: 'Bad', color: 'neon' }, { cookie })
    expect(badColor.status).toBe(400)
    const blank = await post('/api/categories', { name: '   ', color: 'teal' }, { cookie })
    expect(blank.status).toBe(400)
  })

  it('deletes its sections but keeps the words in the library', async () => {
    const cookie = await signUp('Cascade')
    const category = await createCategory(cookie, 'Haushalt')
    const section = await createSection(cookie, category.id, 'Küche')
    const word = await createWord(cookie, sampleWord('der Topf'), [section.id])

    expect((await del(`/api/categories/${category.id}`, undefined, { cookie })).status).toBe(200)

    const sections = await json<List<Section>>(await get('/api/sections', cookie))
    expect(sections.sections).toEqual([])

    const survived = await json<{ word: { id: string; sectionIds: string[] } }>(
      await get(`/api/words/${word.id}`, cookie),
    )
    expect(survived.word.sectionIds).toEqual([])
  })
})

describe('sections', () => {
  it('creates sections under a category and refuses a foreign category', async () => {
    const cookie = await signUp('SectionOwner')
    const category = await createCategory(cookie, 'Schule')
    const created = await createSection(cookie, category.id, 'Vokabeln')
    expect(created.categoryId).toBe(category.id)

    const listed = await json<List<Section>>(await get('/api/sections', cookie))
    expect(listed.sections?.map((s) => s.name)).toEqual(['Vokabeln'])

    const orphan = await post(
      '/api/sections',
      { categoryId: '00000000000000000000000000', name: 'Ghost' },
      { cookie },
    )
    expect(orphan.status).toBe(404)
  })

  it('deleting a section unlinks its words without deleting them', async () => {
    const cookie = await signUp('Unlinker')
    const category = await createCategory(cookie, 'Auto')
    const section = await createSection(cookie, category.id, 'Verben')
    const word = await createWord(cookie, sampleWord('fahren'), [section.id])

    expect((await del(`/api/sections/${section.id}`, undefined, { cookie })).status).toBe(200)

    const after = await json<{ word: { sectionIds: string[] } }>(
      await get(`/api/words/${word.id}`, cookie),
    )
    expect(after.word.sectionIds).toEqual([])
    expect((await get(`/api/words/${word.id}`, cookie)).status).toBe(200)
  })

  it('never lets another account rename or delete it', async () => {
    const owner = await signUp('Owner')
    const stranger = await signUp('Stranger')
    const category = await createCategory(owner, 'Privat')
    const section = await createSection(owner, category.id, 'Geheim')

    const rename = await put(
      `/api/sections/${section.id}`,
      { name: 'Hacked' },
      { cookie: stranger },
    )
    expect(rename.status).toBe(404)
    expect((await del(`/api/sections/${section.id}`, undefined, { cookie: stranger })).status).toBe(
      404,
    )

    const still = await json<List<Section>>(await get('/api/sections', owner))
    expect(still.sections?.[0]?.name).toBe('Geheim')
  })

  it('reorders every section of a category at once', async () => {
    const cookie = await signUp('Organizer')
    const category = await createCategory(cookie, 'Reise')
    const a = await createSection(cookie, category.id, 'Alpha')
    const b = await createSection(cookie, category.id, 'Beta')
    const c = await createSection(cookie, category.id, 'Gamma')

    const res = await post(
      '/api/sections/reorder',
      { categoryId: category.id, sectionIds: [c.id, a.id, b.id] },
      { cookie },
    )
    expect(res.status).toBe(200)

    const listed = await json<List<Section & { sortOrder: number }>>(
      await get('/api/sections', cookie),
    )
    expect(listed.sections?.map((s) => s.name)).toEqual(['Gamma', 'Alpha', 'Beta'])
    expect(listed.sections?.map((s) => s.sortOrder)).toEqual([0, 1, 2])
  })

  it('rejects partial, foreign and cross-user reorder lists', async () => {
    const cookie = await signUp('Picky')
    const stranger = await signUp('PickyStranger')
    const category = await createCategory(cookie, 'Sport')
    const other = await createCategory(cookie, 'Musik')
    const a = await createSection(cookie, category.id, 'Alpha')
    const b = await createSection(cookie, category.id, 'Beta')
    const elsewhere = await createSection(cookie, other.id, 'Fremd')

    // Missing one section.
    expect(
      (await post('/api/sections/reorder', { categoryId: category.id, sectionIds: [a.id] }, { cookie }))
        .status,
    ).toBe(404)
    // A section from another category.
    expect(
      (
        await post(
          '/api/sections/reorder',
          { categoryId: category.id, sectionIds: [a.id, elsewhere.id] },
          { cookie },
        )
      ).status,
    ).toBe(404)
    // Another account's category.
    expect(
      (
        await post(
          '/api/sections/reorder',
          { categoryId: category.id, sectionIds: [a.id, b.id] },
          { cookie: stranger },
        )
      ).status,
    ).toBe(404)

    const listed = await json<List<Section>>(await get('/api/sections', cookie))
    expect(listed.sections?.map((s) => s.name)).toEqual(['Alpha', 'Beta', 'Fremd'])
  })
})
