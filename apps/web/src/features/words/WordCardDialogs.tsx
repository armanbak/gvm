import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import type { BulkWordsAction, Category, Section, StoredWord, Word } from '@wortschatz/shared'
import { AiDialog } from '../ai/AiDialog'
import { SectionPicker } from './SectionPicker'
import { WordEditDrawer } from './WordEditDrawer'

export type DeriveTask = 'regenerate' | 'derive_noun_from_verb' | 'derive_verb_from_noun'

/** Everything a card can open, kept in one object so the hook stays small. */
export interface CardDialogState {
  editId: string | null
  picker: { mode: 'move' | 'copy'; word: StoredWord } | null
  confirm: { action: 'smartDelete' | 'deleteAll'; word: StoredWord } | null
  ai: { task: DeriveTask; word: StoredWord } | null
}

export const EMPTY_CARD_DIALOGS: CardDialogState = {
  editId: null,
  picker: null,
  confirm: null,
  ai: null,
}

interface WordCardDialogsProps {
  state: CardDialogState
  close: (key: keyof CardDialogState) => void
  categories: Category[]
  sections: Section[]
  /** Scopes the move / smart-delete so they only leave the viewed scope. */
  sectionId?: string
  categoryId?: string
  busy: boolean
  run: (
    action: BulkWordsAction['action'],
    wordIds: string[],
    extra?: Record<string, unknown>,
  ) => Promise<boolean>
  /** The drawer saved: the list refreshes where it is. */
  onEditChanged: () => void
  /** The drawer deleted a word: the list drops it in place. */
  onDeletedWord: (wordId: string) => void
  /** Regenerate wrote an answer over an existing record. */
  onReplace: (source: StoredWord, next: Word) => void
  /** A derived entry was created. */
  onCreate: () => void
}

/** The drawer, the pickers and the AI dialog a word card can open. */
export function WordCardDialogs({
  state,
  close,
  categories,
  sections,
  sectionId,
  categoryId,
  busy,
  run,
  onEditChanged,
  onDeletedWord,
  onReplace,
  onCreate,
}: WordCardDialogsProps) {
  const { editId, picker, confirm, ai } = state
  return (
    <>
      <WordEditDrawer
        open={editId !== null}
        wordId={editId}
        onOpenChange={(open) => {
          if (!open) close('editId')
        }}
        onChanged={onEditChanged}
        onDeleted={onDeletedWord}
      />

      {picker && (
        <SectionPicker
          open
          title={picker.mode === 'move' ? 'Move to section' : 'Copy to sections'}
          categories={categories}
          sections={sections}
          disabledSectionIds={picker.word.sectionIds}
          onOpenChange={(open) => {
            if (!open) close('picker')
          }}
          onPick={(targetSectionId) => {
            const { mode, word } = picker
            close('picker')
            if (mode === 'move') {
              void run('move', [word.id], {
                targetSectionId,
                currentSectionId: sectionId,
                currentCategoryId: categoryId,
              })
            }
          }}
          onPickMultiple={
            picker.mode === 'copy'
              ? (targetSectionIds) => {
                  const { word } = picker
                  close('picker')
                  void run('copy', [word.id], { targetSectionIds })
                }
              : undefined
          }
        />
      )}

      {confirm && (
        <ConfirmDialog
          open
          title={
            confirm.action === 'smartDelete'
              ? sectionId
                ? `Remove ${confirm.word.lemma} from this section?`
                : categoryId
                  ? `Remove ${confirm.word.lemma} from this category?`
                  : `Delete ${confirm.word.lemma}?`
              : `Delete ${confirm.word.lemma}?`
          }
          description={
            confirm.action === 'smartDelete'
              ? sectionId || categoryId
                ? 'The word stays in the library and everywhere else it is filed.'
                : 'The word, its meanings and its examples are removed from every section. It cannot be undone.'
              : 'The word, its meanings and its examples are removed from every section. It cannot be undone.'
          }
          confirmLabel="Delete"
          busy={busy}
          onOpenChange={(open) => {
            if (!open) close('confirm')
          }}
          onConfirm={() => {
            const { action, word } = confirm
            close('confirm')
            if (action === 'smartDelete') {
              void run(action, [word.id], {
                currentSectionId: sectionId,
                currentCategoryId: categoryId,
              })
            } else {
              void run(action, [word.id])
            }
          }}
        />
      )}

      {ai && (
        <AiDialog
          open
          task={ai.task}
          mode={ai.task === 'regenerate' ? 'fill' : 'save'}
          initial={ai.word.lemma}
          initialType={
            ai.task === 'derive_noun_from_verb'
              ? 'noun'
              : ai.task === 'derive_verb_from_noun'
                ? 'verb'
                : ai.word.type
          }
          onOpenChange={(open) => {
            if (!open) close('ai')
          }}
          onFill={(word) => onReplace(ai.word, word)}
          onSaved={onCreate}
        />
      )}
    </>
  )
}
