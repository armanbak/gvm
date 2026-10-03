import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Category, Section } from '@wortschatz/shared'

const STORAGE_KEY = 'wortschatz.scope.v1'

/** Which slice of the library the learner looks at: everything, or one place. */
export interface ScopeSelection {
  scope: 'all' | 'category' | 'section'
  id?: string
}

const ALL: ScopeSelection = { scope: 'all' }

function load(): ScopeSelection {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...ALL }
    const parsed = JSON.parse(raw) as Partial<ScopeSelection>
    if (parsed.scope === 'category' || parsed.scope === 'section') {
      if (typeof parsed.id === 'string' && parsed.id.length > 0)
        return { scope: parsed.scope, id: parsed.id }
      return { ...ALL }
    }
    return { ...ALL }
  } catch {
    return { ...ALL }
  }
}

const initialState: ScopeSelection = load()

const scopeSlice = createSlice({
  name: 'scope',
  initialState,
  reducers: {
    setScope(_state, action: PayloadAction<ScopeSelection>) {
      return { ...action.payload }
    },
    clearScope() {
      return { ...ALL }
    },
  },
})

export const { setScope, clearScope } = scopeSlice.actions
export const scopeReducer = scopeSlice.reducer

/** Where the Library nav button leads: back to the selected place, not always All words. */
export function libraryPathForScope(selection: ScopeSelection): string {
  if (selection.scope === 'section' && selection.id) return `/library/section/${selection.id}`
  if (selection.scope === 'category' && selection.id) return `/library/category/${selection.id}`
  return '/library'
}

/** Human label for the practised place, falling back to everything. */
export function describeScope(
  categories: Category[],
  sections: Section[],
  selection: ScopeSelection,
): string {
  if (selection.scope === 'section') {
    const section = sections.find((s) => s.id === selection.id)
    if (section) return section.name
  }
  if (selection.scope === 'category') {
    const category = categories.find((c) => c.id === selection.id)
    if (category) return category.name
  }
  return 'All words'
}

/** Local mirror of the scope so a refresh keeps the selected place. */
export function persistScope(selection: ScopeSelection): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(selection))
  } catch {
    /* private mode: the scope simply does not survive a refresh */
  }
}
