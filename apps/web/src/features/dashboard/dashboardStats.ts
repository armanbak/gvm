import type { Category, Section, StoredWord } from '@wortschatz/shared'

/** Shared shape for every progress readout: known vs still-learning. */
export interface ProgressStat {
  total: number
  known: number
  /** Words with `knownStatus === 'unknown'`: what Learn calls "Still learning". */
  learning: number
  /** Rounded 0–100 share of known words. 0 when there is nothing to measure. */
  pct: number
}

export interface SectionProgress extends ProgressStat {
  section: Section
}

export interface CategoryProgress extends ProgressStat {
  category: Category
  sections: SectionProgress[]
}

export interface DashboardStats {
  overall: ProgressStat
  /** Words filed in no (known) section: counted overall, never per-category. */
  unfiled: ProgressStat
  categories: CategoryProgress[]
}

export function statOf(total: number, known: number): ProgressStat {
  const safeTotal = Math.max(0, total)
  const safeKnown = Math.min(Math.max(0, known), safeTotal)
  return {
    total: safeTotal,
    known: safeKnown,
    learning: safeTotal - safeKnown,
    pct: safeTotal === 0 ? 0 : Math.round((safeKnown / safeTotal) * 100),
  }
}

function dedupe(words: StoredWord[]): StoredWord[] {
  const seen = new Set<string>()
  return words.filter((word) => {
    if (seen.has(word.id)) return false
    seen.add(word.id)
    return true
  })
}

/**
 * Aggregates known / still-learning counts client-side from the words the
 * library queries already return. A word in several sections counts once in
 * each of its sections, but only once per category and once overall.
 */
export function computeDashboardStats(
  categories: Category[],
  sections: Section[],
  words: StoredWord[],
): DashboardStats {
  const unique = dedupe(words)
  const sectionIds = new Set(sections.map((section) => section.id))
  const knownIds = new Set(
    unique.filter((word) => word.knownStatus === 'known').map((word) => word.id),
  )

  const overall = statOf(unique.length, knownIds.size)

  const unfiledWords = unique.filter(
    (word) => word.sectionIds.length === 0 || !word.sectionIds.some((id) => sectionIds.has(id)),
  )
  const unfiled = statOf(
    unfiledWords.length,
    unfiledWords.filter((word) => knownIds.has(word.id)).length,
  )

  const sectionsOf = (categoryId: string): Section[] =>
    sections.filter((section) => section.categoryId === categoryId)

  const categoriesOut: CategoryProgress[] = categories.map((category) => {
    const owned = new Set(sectionsOf(category.id).map((section) => section.id))
    const inCategory = unique.filter((word) => word.sectionIds.some((id) => owned.has(id)))
    const sectionProgress: SectionProgress[] = sectionsOf(category.id).map((section) => {
      const inSection = unique.filter((word) => word.sectionIds.includes(section.id))
      return {
        section,
        ...statOf(inSection.length, inSection.filter((word) => knownIds.has(word.id)).length),
      }
    })
    return {
      category,
      ...statOf(inCategory.length, inCategory.filter((word) => knownIds.has(word.id)).length),
      sections: sectionProgress,
    }
  })

  return { overall, unfiled, categories: categoriesOut }
}
