import { useCallback, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  WORD_TYPE_LABELS,
  type BulkWordsAction,
  type Category,
  type Section,
  type StoredWord,
  type Word,
} from '@wortschatz/shared'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { useRunWordActionMutation, useUpdateWordMutation } from '../api/apiSlice'
import { copyText } from '../import/copyText'
import { EMPTY_CARD_DIALOGS, WordCardDialogs, type CardDialogState } from './WordCardDialogs'
import type { WordCardAction } from './WordCardMenu'

const ACTION_LABEL: Partial<Record<BulkWordsAction['action'], string>> = {
  markImportant: 'starred',
  unmarkImportant: 'unstarred',
  markKnown: 'marked as known',
  markUnknown: 'moved back to learning',
  deleteAll: 'deleted',
  smartDelete: 'removed from this section',
  removeFromSection: 'removed from this section',
  move: 'moved',
  copy: 'copied',
}

interface UseWordCardActionsOptions {
  categories: Category[]
  sections: Section[]
  /** Present when the list is scoped to one section. */
  sectionId?: string
  /** Present when the list is scoped to one category. */
  categoryId?: string
  /** Called whenever the list should start over. */
  onListChanged: () => void
  notify: (message: string) => void
}

export interface WordCardActions {
  run: (
    action: BulkWordsAction['action'],
    wordIds: string[],
    extra?: Record<string, unknown>,
  ) => Promise<boolean>
  busy: boolean
  onAction: (action: WordCardAction, word: StoredWord) => void
  onSetMain: (word: StoredWord, index: number) => void
  /** Drawer, pickers, confirms and AI: render it next to the list. */
  node: ReactNode
}

function wordAsText(word: StoredWord): string {
  const head = word.type === 'noun' ? `${word.details.article} ${word.lemma}` : word.lemma
  const lines = [`${head} (${WORD_TYPE_LABELS[word.type]})`]
  word.meanings.forEach((meaning, index) => {
    lines.push(`${index + 1}. ${meaning.germanExplanation}`)
    lines.push(`   ${meaning.persian}`)
    meaning.examples.forEach((example) => lines.push(`   - ${example.german}`))
  })
  return lines.join('\n')
}

/** Every per-card shortcut in one place, so the page only wires the list. */
export function useWordCardActions({
  categories,
  sections,
  sectionId,
  categoryId,
  onListChanged,
  notify,
}: UseWordCardActionsOptions): WordCardActions {
  const [runAction, actionState] = useRunWordActionMutation()
  const [updateWord] = useUpdateWordMutation()
  const isDesktop = useMediaQuery('(min-width: 768px)')
  const navigate = useNavigate()
  const location = useLocation()
  const [dialogs, setDialogs] = useState<CardDialogState>(EMPTY_CARD_DIALOGS)

  const close = useCallback(
    (key: keyof CardDialogState) => setDialogs((current) => ({ ...current, [key]: null })),
    [],
  )
  const open = useCallback((next: Partial<CardDialogState>) => {
    setDialogs((current) => ({ ...current, ...next }))
  }, [])

  const run = useCallback(
    async (
      action: BulkWordsAction['action'],
      wordIds: string[],
      extra?: Record<string, unknown>,
    ) => {
      if (wordIds.length === 0) return false
      try {
        const result = await runAction({ action, wordIds, ...extra }).unwrap()
        const count = result.affected || wordIds.length
        notify(`${count} ${count === 1 ? 'word' : 'words'} ${ACTION_LABEL[action] ?? 'updated'}`)
        onListChanged()
        return true
      } catch {
        notify('That did not work. Please try again.')
        return false
      }
    },
    [runAction, onListChanged, notify],
  )

  const onAction = useCallback(
    (action: WordCardAction, word: StoredWord) => {
      switch (action) {
        case 'edit':
          if (isDesktop) open({ editId: word.id })
          else navigate(`/words/${word.id}`, { state: { from: location.pathname } })
          return
        case 'regenerate':
          open({ ai: { task: 'regenerate', word } })
          return
        case 'deriveNoun':
          open({ ai: { task: 'derive_noun_from_verb', word } })
          return
        case 'deriveVerb':
          open({ ai: { task: 'derive_verb_from_noun', word } })
          return
        case 'star':
          void run(word.isImportant ? 'unmarkImportant' : 'markImportant', [word.id])
          return
        case 'known':
          void run(word.knownStatus === 'known' ? 'markUnknown' : 'markKnown', [word.id])
          return
        case 'move':
          open({ picker: { mode: 'move', word } })
          return
        case 'copyToSection':
          open({ picker: { mode: 'copy', word } })
          return
        case 'removeFromSection':
          void run('removeFromSection', [word.id], { currentSectionId: sectionId })
          return
        case 'smartDelete':
        case 'deleteAll':
          open({ confirm: { action, word } })
          return
        case 'copyWord':
          void copyText(wordAsText(word)).then((ok) =>
            notify(ok ? `Copied ${word.lemma}` : 'Could not copy to the clipboard.'),
          )
          return
      }
    },
    [isDesktop, navigate, location.pathname, open, run, sectionId, notify],
  )

  const onSetMain = useCallback(
    (word: StoredWord, index: number) => {
      const meanings = word.meanings.map((meaning, i) => ({ ...meaning, isMain: i === index }))
      void updateWord({ id: word.id, word: { ...word, meanings } as Word }).unwrap()
    },
    [updateWord],
  )

  const onReplace = useCallback(
    (source: StoredWord, next: Word) => {
      // The AI answer carries no user history, so keep the record it replaces.
      const merged = {
        ...next,
        cefrLevel: source.cefrLevel,
        isImportant: source.isImportant,
        knownStatus: source.knownStatus,
        notes: source.notes,
      } as Word
      void updateWord({ id: source.id, word: merged })
        .unwrap()
        .then(() => {
          close('ai')
          onListChanged()
          notify('Regenerated')
        })
        .catch(() => notify('That did not work. Please try again.'))
    },
    [updateWord, close, onListChanged, notify],
  )

  const onCreate = useCallback(() => {
    close('ai')
    onListChanged()
    notify('Created')
  }, [close, onListChanged, notify])

  const node = (
    <WordCardDialogs
      state={dialogs}
      close={close}
      categories={categories}
      sections={sections}
      sectionId={sectionId}
      categoryId={categoryId}
      busy={actionState.isLoading}
      run={run}
      onEditChanged={onListChanged}
      onReplace={onReplace}
      onCreate={onCreate}
    />
  )

  return { run, busy: actionState.isLoading, onAction, onSetMain, node }
}
