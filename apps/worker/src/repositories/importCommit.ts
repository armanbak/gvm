import type {
  Category,
  CommitResult,
  ImportCommit,
  ImportItem,
  ImportTarget,
} from '@wortschatz/shared'
import {
  entryKey,
  entryToWord,
  importInputFromWrapper,
  type ExportWrapper,
} from '@wortschatz/shared'
import { notFound } from '../lib/http'
import { nowIso, ulid } from '../lib/ids'
import { runBatch, type BatchStatement, type Db } from './db'
import * as t from './schema'
import { getCategory, listCategories } from './categories'
import { linkOrders } from './links'
import { getSection, listSections } from './sections'
import { createWordStatements, updateWordStatements } from './wordWrite'
import { ownedWordIds, wordSectionMap } from './words'

/**
 * Turns a reviewed import into one set of statements. Categories and sections
 * the file asks for are generated here too, so the whole commit runs as a
 * single D1 batch — either the import lands or none of it does.
 */
class FolderPlan {
  readonly statements: BatchStatement[] = []
  readonly categories = new Map<string, { id: string; color: string }>()
  readonly sections = new Map<string, string>()
  readonly sectionCategory = new Map<string, string>()
  createdCategories = 0
  createdSections = 0

  private categoryOrder: number
  private sectionOrder = new Map<string, number>()
  private readonly now = nowIso()

  private constructor(
    private readonly db: Db,
    private readonly userId: string,
    categories: Category[],
    sections: Awaited<ReturnType<typeof listSections>>,
  ) {
    this.categoryOrder = Math.max(0, ...categories.map((c) => c.sortOrder)) + 1
    for (const category of categories) {
      this.categories.set(category.name.toLowerCase(), { id: category.id, color: category.color })
    }
    for (const section of sections) {
      this.sections.set(this.sectionKey(section.categoryId, section.name), section.id)
      this.sectionCategory.set(section.id, section.categoryId)
      const current = this.sectionOrder.get(section.categoryId) ?? 0
      this.sectionOrder.set(section.categoryId, Math.max(current, section.sortOrder + 1))
    }
  }

  static async open(db: Db, userId: string): Promise<FolderPlan> {
    return new FolderPlan(
      db,
      userId,
      await listCategories(db, userId),
      await listSections(db, userId),
    )
  }

  private sectionKey(categoryId: string, name: string): string {
    return `${categoryId}|${name.trim().toLowerCase()}`
  }

  ensureCategory(name: string, color: string): string {
    const key = name.trim().toLowerCase()
    const known = this.categories.get(key)
    if (known) return known.id
    const id = ulid()
    const sortOrder = this.categoryOrder++
    this.categories.set(key, { id, color })
    this.sectionOrder.set(id, 1)
    this.statements.push(
      this.db.insert(t.categories).values({
        id,
        userId: this.userId,
        name,
        color,
        sortOrder,
        createdAt: this.now,
        updatedAt: this.now,
      }),
    )
    this.createdCategories += 1
    return id
  }

  ensureSection(categoryId: string, name: string): string {
    const key = this.sectionKey(categoryId, name)
    const known = this.sections.get(key)
    if (known) return known
    const id = ulid()
    const sortOrder = this.sectionOrder.get(categoryId) ?? 1
    this.sectionOrder.set(categoryId, sortOrder + 1)
    this.sections.set(key, id)
    this.sectionCategory.set(id, categoryId)
    this.statements.push(
      this.db.insert(t.sections).values({
        id,
        userId: this.userId,
        categoryId,
        name,
        sortOrder,
        createdAt: this.now,
        updatedAt: this.now,
      }),
    )
    this.createdSections += 1
    return id
  }
}

/** The folder ids one item should end up in: its target plus the file's own. */
function sectionsOf(plan: FolderPlan, item: ImportItem, target?: string): string[] {
  const ids = new Set<string>()
  if (target) ids.add(target)
  for (const placement of item.placements ?? []) {
    const categoryId = plan.ensureCategory(placement.category, placement.color)
    ids.add(plan.ensureSection(categoryId, placement.section))
  }
  return [...ids]
}

async function resolveTarget(plan: FolderPlan, db: Db, userId: string, target?: ImportTarget) {
  if (!target) return {}
  if (target.sectionId) {
    const section = await getSection(db, userId, target.sectionId)
    if (!section) throw notFound('That section no longer exists.')
    return { sectionId: section.id, categoryId: section.categoryId }
  }
  if (target.categoryId && !(await getCategory(db, userId, target.categoryId))) {
    throw notFound('That category no longer exists.')
  }
  if (!target.newSectionName) {
    return target.categoryId ? { categoryId: target.categoryId } : {}
  }
  const categoryId = target.categoryId
    ? target.categoryId
    : plan.ensureCategory(target.newCategoryName!, target.newCategoryColor ?? 'slate')
  return { sectionId: plan.ensureSection(categoryId, target.newSectionName), categoryId }
}

/** Writes a whole reviewed import. Nothing is touched until every id checks out. */
export async function commitImport(
  db: Db,
  userId: string,
  body: ImportCommit,
): Promise<CommitResult> {
  const plan = await FolderPlan.open(db, userId)
  const target = await resolveTarget(plan, db, userId, body.target)

  const existingIds = body.items.flatMap((item) => (item.existingId ? [item.existingId] : []))
  const owned = new Set(await ownedWordIds(db, userId, existingIds))
  if (existingIds.some((id) => !owned.has(id))) throw notFound('That word no longer exists.')

  const itemSections = body.items.map((item) => sectionsOf(plan, item, target.sectionId))
  const nextOrder = await linkOrders(db, userId, [...new Set(itemSections.flat())])
  const replacing = body.items
    .filter(
      (item) =>
        item.existingId &&
        item.choice !== 'skip' &&
        item.choice !== 'add' &&
        item.choice !== 'keepBoth',
    )
    .map((item) => item.existingId!)
  const links = await wordSectionMap(db, userId, replacing)

  const result: CommitResult = {
    added: 0,
    replaced: 0,
    skipped: 0,
    linked: 0,
    categories: 0,
    sections: 0,
  }
  const statements: BatchStatement[] = []

  for (const [index, item] of body.items.entries()) {
    const sectionIds = itemSections[index]!
    if (item.choice === 'skip') {
      result.skipped += 1
      continue
    }
    if (item.choice === 'replace' || item.choice === 'linkOnly') {
      if (item.choice === 'replace') {
        const update = await updateWordStatements(
          db,
          userId,
          item.existingId!,
          entryToWord(item.entry),
        )
        if (!update) throw notFound('That word no longer exists.')
        statements.push(...update)
        result.replaced += 1
      } else {
        result.linked += 1
      }
      const have = links.get(item.existingId!) ?? []
      const missing = sectionIds.filter((id) => !have.includes(id))
      for (const sectionId of missing) {
        const sortOrder = nextOrder.get(sectionId) ?? 0
        nextOrder.set(sectionId, sortOrder + 1)
        statements.push(linkStatement(db, userId, item.existingId!, sectionId, sortOrder))
      }
      continue
    }
    const pending = await createWordStatements(
      db,
      userId,
      entryToWord(item.entry),
      sectionIds,
      nextOrder,
    )
    statements.push(...pending.statements)
    result.added += 1
  }

  const sectionId = target.sectionId ?? itemSections.flat()[0]
  await runBatch(db, [...plan.statements, ...statements])
  return {
    ...result,
    categories: plan.createdCategories,
    sections: plan.createdSections,
    ...(sectionId
      ? { sectionId, categoryId: target.categoryId ?? plan.sectionCategory.get(sectionId) }
      : {}),
  }
}

function linkStatement(
  db: Db,
  userId: string,
  wordId: string,
  sectionId: string,
  sortOrder: number,
): BatchStatement {
  const now = nowIso()
  return db
    .insert(t.sectionWords)
    .values({ sectionId, wordId, userId, sortOrder, createdAt: now, updatedAt: now })
}

/** Wipes the library, then replays an export file through the same commit path. */
export async function restoreImport(
  db: Db,
  userId: string,
  backup: ExportWrapper,
): Promise<CommitResult> {
  const { wipeLibrary } = await import('./backup')
  await wipeLibrary(db, userId)
  const input = importInputFromWrapper(backup)
  return commitImport(db, userId, {
    items: input.entries.map((entry) => ({
      entry,
      choice: 'add' as const,
      placements: input.placements[entryKey(entry)],
    })),
  })
}
