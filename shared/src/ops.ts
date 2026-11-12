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

/**
 * Move from a section the reader is looking at: the word gains the target and
 * leaves the current section only, so links into every other section survive.
 * Moving onto the section it already sits in changes nothing.
 */
export function planMoveFromSection(
  currentSectionIds: string[],
  currentSectionId: string,
  targetSectionId: string,
): WordSectionPlan {
  if (currentSectionId === targetSectionId) return { linksToAdd: [], linksToRemove: [] }
  return {
    linksToAdd: currentSectionIds.includes(targetSectionId) ? [] : [targetSectionId],
    linksToRemove: currentSectionIds.includes(currentSectionId) ? [currentSectionId] : [],
  }
}

/**
 * Move from a whole category the reader is looking at: the word gains the
 * target and leaves every section of that category, so links filed outside
 * the category survive. A target inside the same category consolidates the
 * word there instead of being unlinked again.
 */
export function planMoveFromCategory(
  currentSectionIds: string[],
  categorySectionIds: string[],
  targetSectionId: string,
): WordSectionPlan {
  return {
    linksToAdd: currentSectionIds.includes(targetSectionId) ? [] : [targetSectionId],
    linksToRemove: currentSectionIds.filter(
      (id) => id !== targetSectionId && categorySectionIds.includes(id),
    ),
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

/**
 * Smart delete from a whole category: drop the word from every section of the
 * category and from a direct category link. The word itself is deleted only
 * when nothing outside the category holds it.
 */
export function planSmartDeleteInCategory(
  currentSectionIds: string[],
  categorySectionIds: string[],
  currentCategoryId?: string,
  directCategoryIds: string[] = [],
): SmartDeleteOutcome {
  const insideSection = currentSectionIds.some((id) => categorySectionIds.includes(id))
  const insideCategory = currentCategoryId
    ? directCategoryIds.includes(currentCategoryId)
    : directCategoryIds.length > 0
  // Not filed here at all: keep the historical full delete.
  if (!insideSection && !insideCategory) return 'delete'
  const outsideSection = currentSectionIds.some((id) => !categorySectionIds.includes(id))
  const outsideCategory = directCategoryIds.some((id) => id !== currentCategoryId)
  return outsideSection || outsideCategory ? 'unlink' : 'delete'
}

/** Bulk variant for the category scope; mirrors `planBulkSmartDelete`. */
export function planBulkSmartDeleteInCategory(
  items: Array<{ wordId: string; sectionIds: string[]; categoryIds?: string[] }>,
  categorySectionIds: string[],
  currentCategoryId?: string,
): { unlinkWordIds: string[]; deleteWordIds: string[] } {
  const unlinkWordIds: string[] = []
  const deleteWordIds: string[] = []
  for (const item of items) {
    const outcome = planSmartDeleteInCategory(
      item.sectionIds,
      categorySectionIds,
      currentCategoryId,
      item.categoryIds ?? [],
    )
    if (outcome === 'unlink') unlinkWordIds.push(item.wordId)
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
