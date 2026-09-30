/**
 * Pure planning helpers for the section/word operations. Keeping them here means
 * move / copy / smart-delete can be unit tested without a database, and the
 * worker + the web app agree on what each action actually does.
 */

export interface WordSectionPlan {
  linksToAdd: string[]
  linksToRemove: string[]
}

/** Copy: the word gains the target section and keeps every existing link. */
export function planCopy(currentSectionIds: string[], targetSectionId: string): WordSectionPlan {
  return currentSectionIds.includes(targetSectionId)
    ? { linksToAdd: [], linksToRemove: [] }
    : { linksToAdd: [targetSectionId], linksToRemove: [] }
}

/** Move: the word ends up in the target section only. */
export function planMove(currentSectionIds: string[], targetSectionId: string): WordSectionPlan {
  return {
    linksToAdd: currentSectionIds.includes(targetSectionId) ? [] : [targetSectionId],
    linksToRemove: currentSectionIds.filter((id) => id !== targetSectionId),
  }
}

export type SmartDeleteOutcome = 'unlink' | 'delete'

/**
 * Smart delete: drop the word from the current section when it still lives
 * somewhere else, otherwise delete the word entirely.
 */
export function planSmartDelete(
  currentSectionIds: string[],
  currentSectionId: string | null | undefined,
): SmartDeleteOutcome {
  if (!currentSectionId) return 'delete'
  const others = currentSectionIds.filter((id) => id !== currentSectionId)
  return others.length > 0 ? 'unlink' : 'delete'
}

/** Bulk variant used by the select-mode action bar; counts what will change. */
export function planBulkSmartDelete(
  items: Array<{ wordId: string; sectionIds: string[] }>,
  currentSectionId: string | null | undefined,
): { unlinkWordIds: string[]; deleteWordIds: string[] } {
  const unlinkWordIds: string[] = []
  const deleteWordIds: string[] = []
  for (const item of items) {
    if (planSmartDelete(item.sectionIds, currentSectionId) === 'unlink')
      unlinkWordIds.push(item.wordId)
    else deleteWordIds.push(item.wordId)
  }
  return { unlinkWordIds, deleteWordIds }
}

/** Returns meanings with exactly one marked main; the chosen index always wins. */
export function setMainMeaning<T extends { isMain: boolean }>(
  meanings: T[],
  mainIndex: number,
): T[] {
  return meanings.map((m, i) => ({ ...m, isMain: i === mainIndex }))
}

/** True when a word carries more than one meaning (enables the meanings UI). */
export function hasMultipleMeanings(count: number): boolean {
  return count > 1
}
