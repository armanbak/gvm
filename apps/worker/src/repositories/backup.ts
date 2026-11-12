import { eq } from 'drizzle-orm'
import type { ExportWord, ImportCounts, WortschatzExport, Word } from '@wortschatz/shared'
import { nowIso } from '../lib/ids'
import type { Db } from './db'
import * as t from './schema'
import { createCategory, deleteCategory, listCategories } from './categories'
import { createSection, deleteSection, listSections } from './sections'
import { deleteWords, createWord } from './wordWrite'
import { listWords } from './words'

const PAGE = 200

/** Everything the backup file contains, read straight from the paged reader. */
export async function exportBackup(db: Db, userId: string): Promise<WortschatzExport> {
  const words: ExportWord[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await listWords(db, userId, { limit: PAGE, sort: 'newest', cursor })
    words.push(...page.words)
    if (!page.nextCursor) break
    cursor = page.nextCursor
  }
  return {
    version: 'wortschatz-export/v1',
    exportedAt: nowIso(),
    categories: await listCategories(db, userId),
    sections: await listSections(db, userId),
    words,
  }
}

function stripIdentity(word: ExportWord): Word {
  const {
    id: _id,
    sectionIds: _sectionIds,
    categoryIds: _categoryIds,
    createdAt: _createdAt,
    updatedAt: _updatedAt,
    ...rest
  } = word
  return rest as Word
}

/** Removes every word, section and category the user owns. */
export async function wipeLibrary(db: Db, userId: string): Promise<void> {
  const ids: string[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await listWords(db, userId, { limit: PAGE, sort: 'newest', cursor })
    ids.push(...page.words.map((word) => word.id))
    if (!page.nextCursor) break
    cursor = page.nextCursor
  }
  await deleteWords(db, userId, ids)
  for (const section of await listSections(db, userId)) {
    await deleteSection(db, userId, section.id)
  }
  for (const category of await listCategories(db, userId)) {
    await deleteCategory(db, userId, category.id)
  }
}

async function existingLemmas(db: Db, userId: string): Promise<Set<string>> {
  const rows = await db
    .select({ type: t.words.type, lemma: t.words.lemma })
    .from(t.words)
    .where(eq(t.words.userId, userId))
  return new Set(rows.map((row) => `${row.type}:${row.lemma.toLowerCase()}`))
}

/**
 * Merge reuses categories and sections that already have the same name so a
 * repeated restore does not multiply them; replace wipes the library first.
 * Words are skipped in merge mode when the same lemma already exists.
 */
export async function importBackup(
  db: Db,
  userId: string,
  backup: WortschatzExport,
  mode: 'merge' | 'replace',
): Promise<ImportCounts> {
  if (mode === 'replace') await wipeLibrary(db, userId)

  const counts: ImportCounts = { categories: 0, sections: 0, words: 0, skipped: 0 }
  const categoryMap = new Map<string, string>()
  const sectionMap = new Map<string, string>()

  const categories = await listCategories(db, userId)
  for (const incoming of backup.categories) {
    const match = categories.find((c) => c.name.toLowerCase() === incoming.name.toLowerCase())
    if (match) {
      categoryMap.set(incoming.id, match.id)
      continue
    }
    const created = await createCategory(db, userId, {
      name: incoming.name,
      color: incoming.color,
    })
    if (created) {
      categoryMap.set(incoming.id, created.id)
      counts.categories += 1
    }
  }

  const sections = await listSections(db, userId)
  for (const incoming of backup.sections) {
    const parentId = categoryMap.get(incoming.categoryId)
    if (!parentId) continue
    const match = sections.find(
      (s) => s.categoryId === parentId && s.name.toLowerCase() === incoming.name.toLowerCase(),
    )
    if (match) {
      sectionMap.set(incoming.id, match.id)
      continue
    }
    const created = await createSection(db, userId, parentId, incoming.name)
    if (created) {
      sectionMap.set(incoming.id, created.id)
      counts.sections += 1
    }
  }

  // Merge skips what the library already knows. Replace has just wiped it, so
  // the file is replayed verbatim: two distinct words may share a lemma, and
  // neither may be dropped. Only merge remembers the keys it has written.
  const seen = mode === 'merge' ? await existingLemmas(db, userId) : new Set<string>()
  for (const incoming of backup.words) {
    const key = `${incoming.type}:${incoming.lemma.toLowerCase()}`
    if (seen.has(key)) {
      counts.skipped += 1
      continue
    }
    const sectionIds = incoming.sectionIds
      .map((id) => sectionMap.get(id))
      .filter((id): id is string => Boolean(id))
    const categoryIds = (incoming.categoryIds ?? [])
      .map((id) => categoryMap.get(id))
      .filter((id): id is string => Boolean(id))
    await createWord(db, userId, stripIdentity(incoming), sectionIds, categoryIds)
    if (mode === 'merge') seen.add(key)
    counts.words += 1
  }

  return counts
}
