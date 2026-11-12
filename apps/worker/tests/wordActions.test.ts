import { describe, expect, it } from 'vitest'
import {
  createCategory,
  createSection,
  createWord,
  get,
  json,
  post,
  runAction,
  sampleWord,
  signUp,
} from './helpers'

interface Stored {
  id: string
  lemma: string
  isImportant: boolean
  knownStatus: string
  sectionIds: string[]
  categoryIds: string[]
}

const wordAt = async (path: string, cookie: string) =>
  json<{ word: Stored }>(await get(path, cookie))

describe('word actions', () => {
  async function fixture() {
    const cookie = await signUp('Actor')
    const category = await createCategory(cookie, 'Bewegung')
    const from = await createSection(cookie, category.id, 'Von')
    const to = await createSection(cookie, category.id, 'Nach')
    const word = await createWord(cookie, sampleWord('der Ball'), [from.id])
    return { cookie, category, from, to, word }
  }

  it('copies, moves and removes words between sections', async () => {
    const { cookie, from, to, word } = await fixture()

    await runAction(cookie, { action: 'copy', wordIds: [word.id], targetSectionId: to.id })
    expect((await wordAt(`/api/words/${word.id}`, cookie)).word.sectionIds.sort()).toEqual(
      [from.id, to.id].sort(),
    )

    await runAction(cookie, { action: 'move', wordIds: [word.id], targetSectionId: to.id })
    expect((await wordAt(`/api/words/${word.id}`, cookie)).word.sectionIds).toEqual([to.id])

    const result = await runAction(cookie, {
      action: 'remove',
      wordIds: [word.id],
      currentSectionId: to.id,
    })
    expect(result.unlinked).toBe(1)
    expect((await wordAt(`/api/words/${word.id}`, cookie)).word.sectionIds).toEqual([])
  })

  it('toggles importance and known status in bulk', async () => {
    const { cookie, word } = await fixture()

    await runAction(cookie, { action: 'markImportant', wordIds: [word.id] })
    expect((await wordAt(`/api/words/${word.id}`, cookie)).word.isImportant).toBe(true)

    await runAction(cookie, { action: 'markKnown', wordIds: [word.id] })
    expect((await wordAt(`/api/words/${word.id}`, cookie)).word.knownStatus).toBe('known')

    await runAction(cookie, { action: 'markUnknown', wordIds: [word.id] })
    await runAction(cookie, { action: 'unmarkImportant', wordIds: [word.id] })
    const reset = await wordAt(`/api/words/${word.id}`, cookie)
    expect(reset.word.isImportant).toBe(false)
    expect(reset.word.knownStatus).toBe('unknown')
  })

  it('smart-delete unlinks while another section still holds the word', async () => {
    const { cookie, from, to, word } = await fixture()
    await runAction(cookie, { action: 'copy', wordIds: [word.id], targetSectionId: to.id })

    const result = await runAction(cookie, {
      action: 'smartDelete',
      wordIds: [word.id],
      currentSectionId: from.id,
    })
    expect(result.unlinked).toBe(1)
    expect(result.deleted).toBe(0)
    expect((await wordAt(`/api/words/${word.id}`, cookie)).word.sectionIds).toEqual([to.id])
  })

  it('smart-delete removes the word entirely from its last section', async () => {
    const { cookie, from, word } = await fixture()

    const result = await runAction(cookie, {
      action: 'smartDelete',
      wordIds: [word.id],
      currentSectionId: from.id,
    })
    expect(result.deleted).toBe(1)
    expect((await get(`/api/words/${word.id}`, cookie)).status).toBe(404)
  })

  it('move from a section keeps the links into every other section', async () => {
    const cookie = await signUp('Mover')
    const categoryA = await createCategory(cookie, 'Erste')
    const a1 = await createSection(cookie, categoryA.id, 'A eins')
    const a2 = await createSection(cookie, categoryA.id, 'A zwei')
    const categoryB = await createCategory(cookie, 'Zweite')
    const b1 = await createSection(cookie, categoryB.id, 'B eins')
    const word = await createWord(cookie, sampleWord('der Stuhl'), [a1.id])
    await runAction(cookie, { action: 'copy', wordIds: [word.id], targetSectionId: a2.id })

    const result = await runAction(cookie, {
      action: 'move',
      wordIds: [word.id],
      targetSectionId: b1.id,
      currentSectionId: a1.id,
    })
    expect(result.affected).toBe(2)
    expect((await wordAt(`/api/words/${word.id}`, cookie)).word.sectionIds.sort()).toEqual(
      [a2.id, b1.id].sort(),
    )
  })

  it('move onto the same section changes nothing', async () => {
    const { cookie, from, word } = await fixture()

    const result = await runAction(cookie, {
      action: 'move',
      wordIds: [word.id],
      targetSectionId: from.id,
      currentSectionId: from.id,
    })
    expect((await wordAt(`/api/words/${word.id}`, cookie)).word.sectionIds).toEqual([from.id])
    expect(result.affected).toBe(0)
  })

  it('move from a category leaves outside links alone', async () => {
    const cookie = await signUp('KategorieMover')
    const categoryA = await createCategory(cookie, 'Erste')
    const a1 = await createSection(cookie, categoryA.id, 'A eins')
    const a2 = await createSection(cookie, categoryA.id, 'A zwei')
    const categoryB = await createCategory(cookie, 'Zweite')
    const b1 = await createSection(cookie, categoryB.id, 'B eins')
    const b2 = await createSection(cookie, categoryB.id, 'B zwei')
    const word = await createWord(cookie, sampleWord('der Stuhl'), [a1.id, a2.id, b1.id])

    const result = await runAction(cookie, {
      action: 'move',
      wordIds: [word.id],
      targetSectionId: b2.id,
      currentCategoryId: categoryA.id,
    })
    expect(result.affected).toBe(2)
    expect((await wordAt(`/api/words/${word.id}`, cookie)).word.sectionIds.sort()).toEqual(
      [b1.id, b2.id].sort(),
    )
  })

  it('move onto a section of the same category consolidates there', async () => {
    const cookie = await signUp('Konsolidierer')
    const categoryA = await createCategory(cookie, 'Erste')
    const a1 = await createSection(cookie, categoryA.id, 'A eins')
    const a2 = await createSection(cookie, categoryA.id, 'A zwei')
    const categoryB = await createCategory(cookie, 'Zweite')
    const b1 = await createSection(cookie, categoryB.id, 'B eins')
    const word = await createWord(cookie, sampleWord('der Tisch'), [a1.id, b1.id])

    await runAction(cookie, {
      action: 'move',
      wordIds: [word.id],
      targetSectionId: a2.id,
      currentCategoryId: categoryA.id,
    })
    expect((await wordAt(`/api/words/${word.id}`, cookie)).word.sectionIds.sort()).toEqual(
      [a2.id, b1.id].sort(),
    )
  })

  it('move from a missing category is rejected', async () => {
    const { cookie, to, word } = await fixture()

    const res = await post(
      '/api/words/actions',
      { action: 'move', wordIds: [word.id], targetSectionId: to.id, currentCategoryId: 'missing' },
      { cookie },
    )
    expect(res.status).toBe(404)
  })

  it('copies to several sections in one call, skipping existing links', async () => {
    const cookie = await signUp('Copier')
    const category = await createCategory(cookie, 'Sammeln')
    const s1 = await createSection(cookie, category.id, 'Eins')
    const s2 = await createSection(cookie, category.id, 'Zwei')
    const s3 = await createSection(cookie, category.id, 'Drei')
    const word = await createWord(cookie, sampleWord('der Stift'), [s1.id])

    const result = await runAction(cookie, {
      action: 'copy',
      wordIds: [word.id],
      targetSectionIds: [s1.id, s2.id, s3.id],
    })
    expect(result.affected).toBe(2)
    expect((await wordAt(`/api/words/${word.id}`, cookie)).word.sectionIds.sort()).toEqual(
      [s1.id, s2.id, s3.id].sort(),
    )
  })

  it('refuses to copy into a section that does not exist', async () => {
    const { cookie, word } = await fixture()

    const res = await post(
      '/api/words/actions',
      { action: 'copy', wordIds: [word.id], targetSectionIds: ['missing'] },
      { cookie },
    )
    expect(res.status).toBe(404)
  })

  it('category smart-delete unlinks shared words and deletes exclusive ones', async () => {
    const cookie = await signUp('Kategorie')
    const categoryA = await createCategory(cookie, 'Erste')
    const a1 = await createSection(cookie, categoryA.id, 'A eins')
    const a2 = await createSection(cookie, categoryA.id, 'A zwei')
    const categoryB = await createCategory(cookie, 'Zweite')
    const b1 = await createSection(cookie, categoryB.id, 'B eins')
    const shared = await createWord(cookie, sampleWord('der Tisch'), [a1.id, b1.id])
    const exclusive = await createWord(cookie, sampleWord('der Stuhl'), [a1.id, a2.id])

    const result = await runAction(cookie, {
      action: 'smartDelete',
      wordIds: [shared.id, exclusive.id],
      currentCategoryId: categoryA.id,
    })
    expect(result.unlinked).toBe(1)
    expect(result.deleted).toBe(1)
    expect((await wordAt(`/api/words/${shared.id}`, cookie)).word.sectionIds).toEqual([b1.id])
    expect((await get(`/api/words/${exclusive.id}`, cookie)).status).toBe(404)
  })

  it('smart-delete removes a directly filed word from its category', async () => {
    const cookie = await signUp('DirektKategorie')
    const category = await createCategory(cookie, 'Alltag')
    const onlyHere = await createWord(cookie, sampleWord('der Löffel'), [], [category.id])

    const result = await runAction(cookie, {
      action: 'smartDelete',
      wordIds: [onlyHere.id],
      currentCategoryId: category.id,
    })
    expect(result.deleted).toBe(1)
    expect((await get(`/api/words/${onlyHere.id}`, cookie)).status).toBe(404)
  })

  it('smart-delete keeps a directly filed word that another category holds', async () => {
    const cookie = await signUp('DirektGeteilt')
    const categoryA = await createCategory(cookie, 'Erste')
    const categoryB = await createCategory(cookie, 'Zweite')
    const word = await createWord(cookie, sampleWord('die Gabel'), [], [categoryA.id, categoryB.id])

    const result = await runAction(cookie, {
      action: 'smartDelete',
      wordIds: [word.id],
      currentCategoryId: categoryA.id,
    })
    expect(result.unlinked).toBe(1)
    expect(result.deleted).toBe(0)
    const stored = await wordAt(`/api/words/${word.id}`, cookie)
    expect(stored.word.categoryIds).toEqual([categoryB.id])
  })

  it('moving a directly filed word out of a category drops the direct link', async () => {
    const cookie = await signUp('DirektMover')
    const categoryA = await createCategory(cookie, 'Erste')
    const categoryB = await createCategory(cookie, 'Zweite')
    const target = await createSection(cookie, categoryB.id, 'Ziel')
    const word = await createWord(cookie, sampleWord('das Messer'), [], [categoryA.id])

    await runAction(cookie, {
      action: 'move',
      wordIds: [word.id],
      targetSectionId: target.id,
      currentCategoryId: categoryA.id,
    })
    const stored = await wordAt(`/api/words/${word.id}`, cookie)
    expect(stored.word.sectionIds).toEqual([target.id])
    expect(stored.word.categoryIds).toEqual([])
  })

  it('refuses remove without a current section and move without a target', async () => {
    const { cookie, from, word } = await fixture()

    const noSection = await post(
      '/api/words/actions',
      { action: 'remove', wordIds: [word.id] },
      { cookie },
    )
    expect(noSection.status).toBe(400)

    const noTarget = await post(
      '/api/words/actions',
      { action: 'move', wordIds: [word.id] },
      { cookie },
    )
    expect(noTarget.status).toBe(400)

    expect((await wordAt(`/api/words/${word.id}`, cookie)).word.sectionIds).toEqual([from.id])
  })

  it('ignores words owned by another account', async () => {
    const { cookie, word } = await fixture()
    const stranger = await signUp('Nosy')
    const theirCategory = await createCategory(stranger, 'Ihres')
    const theirSection = await createSection(stranger, theirCategory.id, 'Ihre')

    const result = await runAction(stranger, {
      action: 'move',
      wordIds: [word.id],
      targetSectionId: theirSection.id,
    })
    expect(result.affected).toBe(0)
    expect((await wordAt(`/api/words/${word.id}`, cookie)).word.sectionIds).toHaveLength(1)

    await runAction(stranger, { action: 'markImportant', wordIds: [word.id] })
    expect((await wordAt(`/api/words/${word.id}`, cookie)).word.isImportant).toBe(false)
  })
})
