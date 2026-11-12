import type { CommitResult, ImportCommit, ImportItem, ImportTarget } from '@wortschatz/shared'
import {
  entryFileKey,
  entryToWord,
  importInputFromWrapper,
  type ExportWrapper,
} from '@wortschatz/shared'
import { HttpError, notFound } from '../lib/http'
import { nowIso } from '../lib/ids'
import { runBatch, type BatchStatement, type Db } from './db'
import * as t from './schema'
import { getCategory } from './categories'
import { FolderPlan } from './folderPlan'
import { linkOrders } from './links'
import { getSection } from './sections'
import { createWordStatements, updateWordStatements } from './wordWrite'
import { ownedWordIds, wordSectionMap } from './words'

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
  // A category chosen without a concrete section is a direct category link,
  // not a no-op. Existing file placements still resolve to their sections.
  const itemCategories = body.items.map(() =>
    target.categoryId && !target.sectionId ? [target.categoryId] : [],
  )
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
    // entryToWord re-validates against the word schema; a row broken by an
    // edit must name itself instead of failing the whole commit opaquely.
    let word: ReturnType<typeof entryToWord>
    try {
      word = entryToWord(item.entry)
    } catch {
      throw new HttpError(
        400,
        'invalid_entry',
        `Word ${index + 1} (“${item.entry.lemma}”) is invalid and was not imported.`,
        [{ path: `items.${index}.entry`, message: 'This entry failed validation.' }],
      )
    }
    if (item.choice === 'replace' || item.choice === 'linkOnly') {
      if (item.choice === 'replace') {
        const update = await updateWordStatements(db, userId, item.existingId!, word)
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
      for (const categoryId of itemCategories[index] ?? []) {
        statements.push(
          db
            .insert(t.categoryWords)
            .values({
              categoryId,
              wordId: item.existingId!,
              userId,
              sortOrder: 0,
              createdAt: nowIso(),
              updatedAt: nowIso(),
            })
            .onConflictDoNothing(),
        )
      }
      continue
    }
    const pending = await createWordStatements(
      db,
      userId,
      word,
      sectionIds,
      nextOrder,
      itemCategories[index] ?? [],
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
      placements: input.placements[entryFileKey(entry)],
    })),
  })
}
