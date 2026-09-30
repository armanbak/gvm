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
