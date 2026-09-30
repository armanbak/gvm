import type { ExportEntry, ExportQuery, ExportWrapper, StoredWord } from '@wortschatz/shared'
import { splitIds, wordToEntry } from '@wortschatz/shared'
import { nowIso } from '../lib/ids'
import type { Db } from './db'
import { listCategories } from './categories'
import { listSections } from './sections'
import { getWordsByIds, listWords } from './words'
import { getUserById } from './users'

const PAGE = 200

interface SectionNode {
  category: { name: string; color: string }
  section: { name: string }
  words: ExportEntry[]
}

/** Every word the scope covers, read a page at a time so the isolate stays small. */
async function wordsForScope(db: Db, userId: string, query: ExportQuery): Promise<StoredWord[]> {
  if (query.scope === 'selection') return getWordsByIds(db, userId, splitIds(query.ids))
  const filter =
    query.scope === 'category'
      ? { categoryId: query.id! }
      : query.scope === 'section'
        ? { sectionId: query.id! }
        : {}
  const words: StoredWord[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await listWords(db, userId, { ...filter, limit: PAGE, sort: 'az', cursor })
    words.push(...page.words)
    if (!page.nextCursor) break
    cursor = page.nextCursor
  }
  return words
}

/**
 * Rebuilds the folder tree around the words in scope. A word in several
 * sections is written into each of them; a word with no section of its own goes
 * to the top-level `words` list so nothing is dropped.
 */
export async function buildExport(
  db: Db,
  userId: string,
  query: ExportQuery,
): Promise<ExportWrapper> {
  const words = await wordsForScope(db, userId, query)
  const sections = await listSections(db, userId)
  const categories = await listCategories(db, userId)
  const categoryOf = new Map(categories.map((category) => [category.id, category]))
  const sectionOf = new Map(sections.map((section) => [section.id, section]))

  const nodes = new Map<string, SectionNode>()
  const order: string[] = []
  const unfiled: ExportEntry[] = []

  for (const word of words) {
    const entry = wordToEntry(word)
    const targets = word.sectionIds
      .map((id) => sectionOf.get(id))
      .filter((section): section is NonNullable<typeof section> => Boolean(section))
    if (!targets.length) {
      unfiled.push(entry)
      continue
    }
    for (const section of targets) {
      const category = categoryOf.get(section.categoryId)
      if (!category) continue
      const key = `${category.id}|${section.id}`
      const node = nodes.get(key) ?? {
        category: { name: category.name, color: category.color },
        section: { name: section.name },
        words: [],
      }
      node.words.push(entry)
      if (!nodes.has(key)) order.push(key)
      nodes.set(key, node)
    }
  }

  const byCategory = new Map<string, ExportWrapper['categories'][number]>()
  const categoryOrder: string[] = []
  for (const key of order) {
    const node = nodes.get(key)!
    const existing = byCategory.get(node.category.name)
    if (existing) {
      existing.sections.push({ name: node.section.name, words: node.words })
      continue
    }
    byCategory.set(node.category.name, {
      name: node.category.name,
      color: node.category.color as ExportWrapper['categories'][number]['color'],
      sections: [{ name: node.section.name, words: node.words }],
    })
    categoryOrder.push(node.category.name)
  }

  const wrapper: ExportWrapper = {
    format: 'wortschatz-export',
    version: 1,
    exportedAt: nowIso(),
    scope: query.scope === 'selection' ? 'selection' : 'backup',
    categories: categoryOrder.map((name) => byCategory.get(name)!),
    words: unfiled,
  }
  // Settings describe how the reader likes their interface, so they travel only
  // with a whole-library backup and never with a folder or a selection.
  if (query.scope === 'library') {
    const me = await getUserById(db, userId)
    if (me) wrapper.settings = me.settings
  }
  return wrapper
}
