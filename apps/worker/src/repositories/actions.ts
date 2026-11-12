import type { WordAction, WordActionResult } from '@wortschatz/shared'
import { planBulkSmartDelete, planBulkSmartDeleteInCategory } from '@wortschatz/shared'
import { badRequest, notFound } from '../lib/http'
import type { Db } from './db'
import {
  copyWordsToSections,
  moveWords,
  setWordFlags,
  unlinkWords,
  unlinkWordsFromAllCategories,
  unlinkWordsFromCategories,
  unlinkWordsFromSections,
} from './links'
import { getSection, ownedSectionIds, sectionIdsByCategory } from './sections'
import { getCategory } from './categories'
import { deleteWords } from './wordWrite'
import { ownedWordIds, wordCategoryMap, wordSectionMap } from './words'

const nothingHappened: WordActionResult = { affected: 0, deleted: 0, unlinked: 0 }

async function requireSection(db: Db, userId: string, id: string | undefined, label: string) {
  if (!id) throw badRequest(`This action needs a ${label} section.`)
  if (!(await getSection(db, userId, id))) throw notFound('That section no longer exists.')
}

/**
 * Single entry point for `POST /api/words/actions`. Section membership is checked
 * against the session user before any row is touched, so a crafted payload cannot
 * move someone else's words.
 */
export async function applyWordAction(
  db: Db,
  userId: string,
  action: WordAction,
): Promise<WordActionResult> {
  // Foreign word ids are dropped rather than reported: a bulk action may race
  // with a delete, and never touching another user's row matters more than a 404.
  const wordIds = await ownedWordIds(db, userId, action.wordIds)
  if (!wordIds.length) return { ...nothingHappened }
  switch (action.action) {
    case 'move': {
      await requireSection(db, userId, action.targetSectionId, 'target')
      // The word leaves the viewed scope only: the current section, or every
      // section of the current category. Without a scope it relocates fully.
      let leave: string[] | undefined
      if (action.currentSectionId) {
        await requireSection(db, userId, action.currentSectionId, 'current')
        leave = [action.currentSectionId]
      } else if (action.currentCategoryId) {
        if (!(await getCategory(db, userId, action.currentCategoryId)))
          throw notFound('That category no longer exists.')
        leave = await sectionIdsByCategory(db, userId, action.currentCategoryId)
      }
      const affected = await moveWords(db, userId, wordIds, action.targetSectionId!, leave)
      // A direct category membership is also a link into the viewed scope:
      // moving to a section replaces it, so the word cannot stay filed twice.
      if (action.currentCategoryId)
        await unlinkWordsFromCategories(db, userId, wordIds, [action.currentCategoryId])
      else if (!action.currentSectionId)
        // Whole-library move keeps the target as the only home, so direct
        // category memberships go with every other section link.
        await unlinkWordsFromAllCategories(db, userId, wordIds)
      return { ...nothingHappened, affected }
    }
    case 'copy': {
      const targets = action.targetSectionIds ?? (action.targetSectionId ? [action.targetSectionId] : [])
      if (!targets.length) throw badRequest('This action needs a target section.')
      const owned = await ownedSectionIds(db, userId, targets)
      if (owned.length !== [...new Set(targets)].length)
        throw notFound('That section no longer exists.')
      const affected = await copyWordsToSections(db, userId, wordIds, targets)
      return { ...nothingHappened, affected }
    }
    case 'remove':
    case 'removeFromSection': {
      await requireSection(db, userId, action.currentSectionId, 'current')
      const unlinked = await unlinkWords(db, userId, wordIds, action.currentSectionId!)
      return { ...nothingHappened, affected: unlinked, unlinked }
    }
    case 'markImportant':
      return {
        ...nothingHappened,
        affected: await setWordFlags(db, userId, wordIds, { isImportant: true }),
      }
    case 'unmarkImportant':
      return {
        ...nothingHappened,
        affected: await setWordFlags(db, userId, wordIds, { isImportant: false }),
      }
    case 'markKnown':
      return {
        ...nothingHappened,
        affected: await setWordFlags(db, userId, wordIds, { knownStatus: 'known' }),
      }
    case 'markUnknown':
      return {
        ...nothingHappened,
        affected: await setWordFlags(db, userId, wordIds, { knownStatus: 'unknown' }),
      }
    case 'deleteAll': {
      const deleted = await deleteWords(db, userId, wordIds)
      return { ...nothingHappened, affected: deleted, deleted }
    }
    case 'smartDelete': {
      if (action.currentSectionId) {
        await requireSection(db, userId, action.currentSectionId, 'current')
      }
      // A whole category: unlink from every section of the category, and delete
      // only the words that live nowhere else.
      if (!action.currentSectionId && action.currentCategoryId) {
        if (!(await getCategory(db, userId, action.currentCategoryId)))
          throw notFound('That category no longer exists.')
        const categorySectionIds = await sectionIdsByCategory(
          db,
          userId,
          action.currentCategoryId,
        )
        const links = await wordSectionMap(db, userId, wordIds)
        const categoryLinks = await wordCategoryMap(db, userId, wordIds)
        const plan = planBulkSmartDeleteInCategory(
          wordIds.map((wordId) => ({
            wordId,
            sectionIds: links.get(wordId) ?? [],
            categoryIds: categoryLinks.get(wordId) ?? [],
          })),
          categorySectionIds,
          action.currentCategoryId,
        )
        if (plan.unlinkWordIds.length) {
          await unlinkWordsFromSections(db, userId, plan.unlinkWordIds, categorySectionIds)
          await unlinkWordsFromCategories(db, userId, plan.unlinkWordIds, [
            action.currentCategoryId,
          ])
        }
        const unlinked = plan.unlinkWordIds.length
        const deleted = await deleteWords(db, userId, plan.deleteWordIds)
        return { affected: unlinked + deleted, deleted, unlinked }
      }
      const links = await wordSectionMap(db, userId, wordIds)
      const plan = planBulkSmartDelete(
        wordIds.map((wordId) => ({ wordId, sectionIds: links.get(wordId) ?? [] })),
        action.currentSectionId,
      )
      const unlinked = plan.unlinkWordIds.length
        ? await unlinkWords(db, userId, plan.unlinkWordIds, action.currentSectionId!)
        : 0
      const deleted = await deleteWords(db, userId, plan.deleteWordIds)
      return { affected: unlinked + deleted, deleted, unlinked }
    }
    default:
      throw badRequest('That action is not supported.')
  }
}
