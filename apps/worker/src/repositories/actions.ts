import type { WordAction } from '@wortschatz/shared'
import { planBulkSmartDelete } from '@wortschatz/shared'
import { badRequest, notFound } from '../lib/http'
import type { Db } from './db'
import { copyWords, moveWords, setWordFlags, unlinkWords } from './links'
import { getSection } from './sections'
import { deleteWords } from './wordWrite'
import { ownedWordIds, wordSectionMap } from './words'

/** What actually happened, so the UI can phrase its toast precisely. */
export interface WordActionResult {
  affected: number
  deleted: number
  unlinked: number
}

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
      const affected = await moveWords(db, userId, wordIds, action.targetSectionId!)
      return { ...nothingHappened, affected }
    }
    case 'copy': {
      await requireSection(db, userId, action.targetSectionId, 'target')
      const affected = await copyWords(db, userId, wordIds, action.targetSectionId!)
      return { ...nothingHappened, affected }
    }
    case 'remove':
    case 'removeFromSection': {
      await requireSection(db, userId, action.currentSectionId, 'current')
      const unlinked = await unlinkWords(db, userId, wordIds, action.currentSectionId!)
      return { ...nothingHappened, affected: unlinked, unlinked }
    }
    case 'markImportant':
      return { ...nothingHappened, affected: await setWordFlags(db, userId, wordIds, { isImportant: true }) }
    case 'unmarkImportant':
      return { ...nothingHappened, affected: await setWordFlags(db, userId, wordIds, { isImportant: false }) }
    case 'markKnown':
      return { ...nothingHappened, affected: await setWordFlags(db, userId, wordIds, { knownStatus: 'known' }) }
    case 'markUnknown':
      return { ...nothingHappened, affected: await setWordFlags(db, userId, wordIds, { knownStatus: 'unknown' }) }
    case 'deleteAll': {
      const deleted = await deleteWords(db, userId, wordIds)
      return { ...nothingHappened, affected: deleted, deleted }
    }
    case 'smartDelete': {
      if (action.currentSectionId) {
        await requireSection(db, userId, action.currentSectionId, 'current')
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
