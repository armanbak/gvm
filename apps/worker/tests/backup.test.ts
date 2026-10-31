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

interface Backup {
  version: string
  categories: { id: string; name: string; color: string }[]
  sections: { id: string; categoryId: string; name: string }[]
  words: { id: string; lemma: string; sectionIds: string[] }[]
}

interface Counts {
  categories: number
  sections: number
  words: number
  skipped: number
}

async function backupOf(cookie: string): Promise<Backup> {
  return json<Backup>(await get('/api/backup', cookie))
}

/** A populated account: one category, one section, one word linked to it. */
async function seededAccount(name: string): Promise<{ cookie: string; backup: Backup }> {
  const cookie = await signUp(name)
  const category = await createCategory(cookie, 'Travel', 'teal')
  const section = await createSection(cookie, category.id, 'At the station')
  await createWord(cookie, sampleWord('Bahnhof'), [section.id])
  return { cookie, backup: await backupOf(cookie) }
}

describe('GET /api/backup', () => {
  it('requires a session', async () => {
    expect((await get('/api/backup')).status).toBe(401)
  })

  it('round-trips categories, sections and word links', async () => {
    const { backup } = await seededAccount('exp1')

    expect(backup.version).toBe('wortschatz-export/v1')
    expect(backup.categories[0]?.name).toBe('Travel')
    expect(backup.sections[0]?.name).toBe('At the station')
    expect(backup.words).toHaveLength(1)
    expect(backup.words[0]).toMatchObject({ lemma: 'Bahnhof' })
    expect(backup.words[0]?.sectionIds).toEqual([backup.sections[0]!.id])
  })
})

describe('GET /api/backup/csv', () => {
  it('serves a downloadable spreadsheet of the words', async () => {
    const { cookie } = await seededAccount('csv1')
    const response = await get('/api/backup/csv', cookie)

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/csv')
    expect(response.headers.get('content-disposition')).toContain('wortschatz-words.csv')
    const text = await response.text()
    expect(text.split('\n')[0]).toContain('lemma;type;article;plural')
    expect(text).toContain('Bahnhof')
  })
})

describe('POST /api/backup', () => {
  it('rejects a body that is not a backup', async () => {
    const cookie = await signUp('badbackup')
    const response = await post('/api/backup', { backup: { version: 'nope' } }, { cookie })
    expect(response.status).toBe(400)
  })

  it('merges without duplicating what is already there', async () => {
    const { cookie, backup } = await seededAccount('merge1')

    const again = await json<Counts>(
      await post('/api/backup', { backup, mode: 'merge' }, { cookie }),
    )
    expect(again).toEqual({ categories: 0, sections: 0, words: 0, skipped: 1 })

    const extended: Backup = {
      ...backup,
      words: [...backup.words, { ...backup.words[0]!, id: 'w-new', lemma: 'Baum' }],
    }
    const merged = await json<Counts>(
      await post('/api/backup', { backup: extended, mode: 'merge' }, { cookie }),
    )
    expect(merged).toMatchObject({ categories: 0, sections: 0, words: 1, skipped: 1 })
    expect((await backupOf(cookie)).words).toHaveLength(2)
  })

  it('replace wipes the target library before restoring', async () => {
    const { backup } = await seededAccount('source')
    const target = await signUp('target')
    await createWord(target, sampleWord('Esel'))

    const counts = await json<Counts>(
      await post('/api/backup', { backup, mode: 'replace' }, { cookie: target }),
    )
    expect(counts).toMatchObject({ categories: 1, sections: 1, words: 1, skipped: 0 })

    const restored = await backupOf(target)
    expect(restored.words.map((word) => word.lemma)).toEqual(['Bahnhof'])
    expect(restored.sections).toHaveLength(1)
  })

  it('replace keeps two different words that share a lemma', async () => {
    const source = await signUp('duplicate-source')
    const category = await createCategory(source, 'Travel', 'teal')
    const section = await createSection(source, category.id, 'At the station')
    await createWord(source, sampleWord('Bank', { notes: 'a bench' }), [section.id])
    await createWord(source, sampleWord('Bank', { notes: 'a financial bank' }), [section.id])
    const backup = await backupOf(source)
    expect(backup.words).toHaveLength(2)

    const target = await signUp('duplicate-target')
    const counts = await json<Counts>(
      await post('/api/backup', { backup, mode: 'replace' }, { cookie: target }),
    )
    expect(counts).toMatchObject({ words: 2, skipped: 0 })
    expect((await backupOf(target)).words.map((word) => word.lemma)).toEqual(['Bank', 'Bank'])
  })
})
