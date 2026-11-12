import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Trash } from '@phosphor-icons/react'
import type { Word, WordType } from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { PageHeader } from '../../components/ui/PageHeader'
import {
  useCreateWordMutation,
  useDeleteWordMutation,
  useGetWordQuery,
  useUpdateWordMutation,
} from '../api/apiSlice'
import { DetailsSection } from './DetailsFields'
import { IdentitySection } from './IdentitySection'
import { MeaningsSection } from './MeaningsEditor'
import {
  changeType,
  isDirty,
  newDraft,
  validate,
  type FieldErrors,
  type WordPatch,
} from './editorState'

interface WordEditorFormProps {
  /** Null means a new word. */
  wordId: string | null
  /** Where save, cancel and delete take the reader in route mode. */
  from: string
  /** In a drawer the title and actions come from the drawer itself. */
  embedded?: boolean
  /** Called with `replace` semantics for save and delete, not for cancel. */
  onLeave: (replace: boolean) => void
  /** Fired after a delete so the list can drop the word without starting over. */
  onDeleted?: (wordId: string) => void
}

/** The whole editor body, shared by the route and the desktop edit drawer. */
export function WordEditorForm({ wordId, from, embedded = false, onLeave, onDeleted }: WordEditorFormProps) {
  const isNew = wordId === null
  const { data } = useGetWordQuery(wordId ?? '', { skip: isNew })
  const [createWord, createState] = useCreateWordMutation()
  const [updateWord, updateState] = useUpdateWordMutation()
  const [deleteWord, deleteState] = useDeleteWordMutation()
  // A new word follows the place being browsed, so adding from a category
  // never silently drops it into All words only.
  const scope = useAppSelector((state) => state.scope)
  const targetSectionIds = scope?.scope === 'section' && scope.id ? [scope.id] : []
  const targetCategoryIds = scope?.scope === 'category' && scope.id ? [scope.id] : []

  const [draft, setDraft] = useState<Word | null>(null)
  const [saved, setSaved] = useState<Word | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [attempted, setAttempted] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)

  useEffect(() => {
    setErrors({})
    setAttempted(false)
    setDraft(isNew ? newDraft() : null)
    setSaved(null)
  }, [wordId, isNew])

  useEffect(() => {
    if (isNew || !data || draft) return
    setDraft(data.word)
    setSaved(data.word)
  }, [isNew, data, draft])

  // The spread cannot be narrowed across the discriminated union, so the patch
  // itself is the type assertion; the draft is re-validated before it is saved.
  const patch = (next: WordPatch) =>
    setDraft((current) => (current ? ({ ...current, ...next } as Word) : null))
  const busy = createState.isLoading || updateState.isLoading || deleteState.isLoading

  async function save(): Promise<void> {
    if (!draft) return
    const found = validate(draft)
    setErrors(found)
    setAttempted(true)
    if (Object.keys(found).length > 0) return
    try {
      if (isNew)
        await createWord({
          word: draft,
          sectionIds: targetSectionIds,
          categoryIds: targetCategoryIds,
        }).unwrap()
      else if (wordId) await updateWord({ id: wordId, word: draft }).unwrap()
      onLeave(true)
    } catch {
      setErrors({ word: 'Saving failed. Please try again.' })
    }
  }

  if (!draft) {
    return <p className="py-10 text-center text-base text-muted">Loading word…</p>
  }

  const deleteButton = !isNew && (
    <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
      <Trash size={18} />
      Delete
    </button>
  )

  return (
    <>
      {!embedded && (
        <>
          <Link
            to={from}
            className="mb-3 inline-flex items-center gap-2 text-base font-semibold text-muted hover:text-text"
          >
            <ArrowLeft size={18} weight="bold" />
            Back
          </Link>
          <PageHeader
            title={isNew ? 'Add word' : draft.lemma || 'Edit word'}
            description={
              isNew ? 'Fill in the word, its meanings and at least two examples.' : draft.type
            }
            actions={deleteButton}
          />
        </>
      )}
      {embedded && (
        <div className="flex items-center justify-between gap-3 pb-1">
          <h2 className="text-lg font-bold">{isNew ? 'Add word' : draft.lemma}</h2>
          {deleteButton}
        </div>
      )}

      {attempted && Object.keys(errors).length > 0 && (
        <p
          role="alert"
          className="mb-3 rounded-control border border-danger bg-danger-soft p-3 text-base"
        >
          Some fields still need attention.
        </p>
      )}
      {errors.word && (
        <p role="alert" className="mb-3 text-base text-danger">
          {errors.word}
        </p>
      )}

      <IdentitySection
        draft={draft}
        errors={errors}
        attempted={attempted}
        aiOpen={aiOpen}
        onAiOpenChange={setAiOpen}
        onPatch={patch}
        onChangeType={(type) => setDraft(changeType(draft, type as WordType))}
        onFill={(word) => setDraft(word)}
      />

      <DetailsSection
        word={draft}
        errors={errors}
        attempted={attempted}
        onChange={(details) => patch({ details })}
      />

      <MeaningsSection
        meanings={draft.meanings}
        errors={errors}
        attempted={attempted}
        onChange={(meanings) => patch({ meanings })}
      />

      <div
        className={[
          'sticky z-30 flex gap-2',
          embedded ? 'bottom-0 bg-surface pb-3 pt-3' : 'above-nav',
        ].join(' ')}
      >
        <button type="button" className="btn btn-outline flex-1" onClick={() => onLeave(false)}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary flex-1"
          onClick={() => void save()}
          disabled={busy || (saved !== null && !isDirty(draft, saved))}
        >
          {createState.isLoading || updateState.isLoading ? 'Saving…' : 'Save'}
        </button>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${draft.lemma}?`}
        description="The word, its meanings and its examples are removed from every section. It cannot be undone."
        confirmLabel="Delete"
        busy={deleteState.isLoading}
        onOpenChange={setConfirmDelete}
        onConfirm={() => {
          if (!wordId) return
          void deleteWord(wordId)
            .unwrap()
            .then(() => {
              onDeleted?.(wordId)
              onLeave(true)
            })
            .catch(() => setConfirmDelete(false))
        }}
      />
    </>
  )
}
