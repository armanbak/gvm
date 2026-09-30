import type { WordType, Word } from '@wortschatz/shared'
import { wordSchema, type Meaning } from '@wortschatz/shared'

/** An empty example row: two are required by the schema before a word can be saved. */
export function newExample(): { german: string; persian: string } {
  return { german: '', persian: '' }
}

export function newMeaning(isMain = true): Meaning {
  return {
    persian: '',
    germanExplanation: '',
    persianNote: null,
    preposition: null,
    prepositionCase: null,
    isMain,
    examples: [newExample(), newExample()],
  }
}

function baseOf(word: Word) {
  return {
    lemma: word.lemma,
    cefrLevel: word.cefrLevel,
    isImportant: word.isImportant,
    knownStatus: word.knownStatus,
    notes: word.notes,
    meanings: word.meanings,
  }
}

/**
 * Switching word type rebuilds the whole draft so `details` is always the shape
 * the new type expects — the union cannot be narrowed by assigning a field.
 */
export function changeType(word: Word, type: WordType): Word {
  const base = baseOf(word)
  switch (type) {
    case 'noun':
      return { ...base, type, details: { article: 'der', plural: '', genitive: null } }
    case 'verb':
      return {
        ...base,
        type,
        details: {
          mainVerb: '',
          praeteritum: '',
          partizipPerfekt: '',
          auxiliary: 'haben',
          isReflexive: false,
          reflexiveCase: null,
          isSeparable: false,
        },
      }
    case 'adjective':
      return { ...base, type, details: { comparative: null, superlative: null, opposite: null } }
    default:
      return { ...base, type, details: { register: 'neutral', usageNote: null } }
  }
}

export function newDraft(): Word {
  return {
    type: 'noun',
    lemma: '',
    cefrLevel: null,
    isImportant: false,
    knownStatus: 'unknown',
    notes: null,
    details: { article: 'der', plural: '', genitive: null },
    meanings: [newMeaning()],
  }
}

/** Field-level messages keyed by `wordSchema`'s issue path, e.g. `meanings.0.persian`. */
export type FieldErrors = Record<string, string>

export function validate(word: Word): FieldErrors {
  const result = wordSchema.safeParse(word)
  if (result.success) return {}
  const errors: FieldErrors = {}
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || 'word'
    if (!(key in errors)) errors[key] = issue.message
  }
  return errors
}

export function isDirty(draft: Word, saved: Word | null): boolean {
  return saved === null || JSON.stringify(draft) !== JSON.stringify(saved)
}

/** Shared keys of the word union, so a patch may carry any variant's `details`. */
export type WordPatch = { [K in keyof Word]?: Word[K] }
