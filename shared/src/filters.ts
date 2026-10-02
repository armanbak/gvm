/**
 * Client-side filter/sort semantics for the Library. The worker applies the same
 * predicates in SQL; these helpers power in-memory lists (Learn, Quiz, Verb
 * groups), the active-filter badge and the unit tests.
 */
import type { Article, CefrLevel, KnownStatus, SortOrder, WordType } from './constants'
import type { StoredWord, Word } from './schemas'

export interface FilterState {
  type: WordType | 'all'
  article: Article | 'all'
  known: 'all' | KnownStatus
  importantOnly: boolean
  cefr: CefrLevel | 'all'
  multiMeaningOnly: boolean
  q: string
}

export const EMPTY_FILTERS: FilterState = {
  type: 'all',
  article: 'all',
  known: 'all',
  importantOnly: false,
  cefr: 'all',
  multiMeaningOnly: false,
  q: '',
}

/** Number of filters that are not at their neutral default (drives the badge). */
export function activeFilterCount(f: FilterState): number {
  let n = 0
  if (f.type !== 'all') n++
  if (f.article !== 'all') n++
  if (f.known !== 'all') n++
  if (f.importantOnly) n++
  if (f.cefr !== 'all') n++
  if (f.multiMeaningOnly) n++
  if (f.q.trim() !== '') n++
  return n
}

export function hasActiveFilters(f: FilterState): boolean {
  return activeFilterCount(f) > 0
}

function wordArticle(word: Word): Article | null {
  return word.type === 'noun' && word.details.article ? word.details.article : null
}

/** True when a word satisfies every active filter (AND semantics). */
export function matchesFilters(word: Word, f: FilterState): boolean {
  if (f.type !== 'all' && word.type !== f.type) return false
  if (f.article !== 'all' && wordArticle(word) !== f.article) return false
  if (f.known !== 'all' && word.knownStatus !== f.known) return false
  if (f.importantOnly && !word.isImportant) return false
  if (f.cefr !== 'all' && word.cefrLevel !== f.cefr) return false
  if (f.multiMeaningOnly && word.meanings.length <= 1) return false
  if (f.q.trim()) {
    const q = f.q.trim().toLowerCase()
    const haystack = [
      word.lemma,
      ...word.meanings.map((m) => m.persian),
      ...word.meanings.map((m) => m.germanExplanation),
      ...word.meanings.flatMap((m) => m.examples.map((e) => e.german)),
    ]
      .join(' ')
      .toLowerCase()
    if (!haystack.includes(q)) return false
  }
  return true
}

/** Newest first by creation time, alphabetical, or important first (then alphabetical). */
export function sortWords(words: StoredWord[], sort: SortOrder): StoredWord[] {
  const copy = [...words]
  if (sort === 'az') {
    copy.sort((a, b) => a.lemma.localeCompare(b.lemma, 'de'))
  } else if (sort === 'important') {
    copy.sort((a, b) => {
      if (a.isImportant !== b.isImportant) return a.isImportant ? -1 : 1
      return a.lemma.localeCompare(b.lemma, 'de')
    })
  } else {
    copy.sort((a, b) => {
      const byCreated = (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
      if (byCreated !== 0) return byCreated
      return (b.id ?? '').localeCompare(a.id ?? '')
    })
  }
  return copy
}

/** Serialises the filter state for RTK Query cache keys and URLs. */
export function filterSearchParams(f: FilterState): Record<string, string> {
  const out: Record<string, string> = {}
  if (f.type !== 'all') out.type = f.type
  if (f.article !== 'all') out.article = f.article
  if (f.known !== 'all') out.known = f.known
  if (f.importantOnly) out.important = '1'
  if (f.cefr !== 'all') out.cefr = f.cefr
  if (f.multiMeaningOnly) out.multi = '1'
  if (f.q.trim()) out.q = f.q.trim()
  return out
}
