import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Trash } from '@phosphor-icons/react'
import * as Dialog from '@radix-ui/react-dialog'
import {
  CEFR_LEVELS,
  KNOWN_STATUSES,
  WORD_TYPES,
  type Word,
  type WordType,
} from '@wortschatz/shared'
import { SelectField, TextArea, TextField } from '../../components/ui/FormField'
import { PageHeader } from '../../components/ui/PageHeader'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { Toggle } from '../../components/ui/Toggle'
import {
  useCreateWordMutation,
  useDeleteWordMutation,
  useGetWordQuery,
  useUpdateWordMutation,
} from '../api/apiSlice'
import { DetailsFields } from './DetailsFields'
import { MeaningsEditor } from './MeaningsEditor'
import { changeType, isDirty, newDraft, validate, type FieldErrors } from './editorState'

const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

/** Shared keys of the word union, so a patch may carry any variant's `details`. */
type WordPatch = { [K in keyof Word]?: Word[K] }

/** Add or edit one word: identity, type details, meanings and examples. */
export default function WordEditorPage() {
  const { wordId } = useParams()
  const isNew = !wordId || wordId === 'new'
  const location = useLocation()
  const navigate = useNavigate()
  const from = (location.state as { from?: string } | null)?.from ?? '/library'

  const { data } = useGetWordQuery(wordId ?? '', { skip: isNew })
  const [createWord, createState] = useCreateWordMutation()
  const [updateWord, updateState] = useUpdateWordMutation()
  const [deleteWord, deleteState] = useDeleteWordMutation()

  const [draft, setDraft] = useState<Word | null>(null)
  const [saved, setSaved] = useState<Word | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [attempted, setAttempted] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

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
      if (isNew) await createWord({ word: draft, sectionIds: [] }).unwrap()
      else await updateWord({ id: wordId!, word: draft }).unwrap()
      navigate(from, { replace: true })
    } catch {
      setErrors({ word: 'Saving failed. Please try again.' })
    }
  }

  if (!draft) {
    return <p className="py-10 text-center text-base text-muted">Loading word…</p>
  }

  return (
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
        actions={
          !isNew && (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
              <Trash size={18} />
              Delete
            </button>
          )
        }
      />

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

      <section className="card mb-3 space-y-3" aria-labelledby="editor-identity">
        <h2 id="editor-identity" className="muted-label">
          Identity
        </h2>
        <TextField
          label="Word"
          value={draft.lemma}
          maxLength={120}
          error={attempted ? errors.lemma : undefined}
          onChange={(lemma) => patch({ lemma })}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label="Type"
            value={draft.type}
            error={attempted ? errors.type : undefined}
            options={WORD_TYPES.map((value) => ({ value, label: titleCase(value) }))}
            onChange={(type) => setDraft(changeType(draft, type as WordType))}
          />
          <SelectField
            label="CEFR level"
            value={draft.cefrLevel ?? ''}
            error={attempted ? errors.cefrLevel : undefined}
            options={[
              { value: '', label: 'Not set' },
              ...CEFR_LEVELS.map((v) => ({ value: v, label: v })),
            ]}
            onChange={(value) => patch({ cefrLevel: (value || null) as Word['cefrLevel'] })}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-md">Learning status</span>
          <SegmentedControl
            name="word-known"
            label="Learning status"
            value={draft.knownStatus}
            options={KNOWN_STATUSES.map((value) => ({ value, label: titleCase(value) }))}
            onChange={(knownStatus) => patch({ knownStatus })}
          />
        </div>
        <Toggle
          label="Star this word"
          checked={draft.isImportant}
          onChange={(isImportant) => patch({ isImportant })}
        />
        <TextArea
          label="Notes"
          rows={3}
          maxLength={2000}
          value={draft.notes ?? ''}
          error={attempted ? errors.notes : undefined}
          onChange={(notes) => patch({ notes: notes || null })}
        />
      </section>

      <section className="card mb-3 space-y-3" aria-labelledby="editor-details">
        <h2 id="editor-details" className="muted-label">
          Grammar
        </h2>
        <DetailsFields
          word={draft}
          errors={attempted ? errors : {}}
          onChange={(details) => patch({ details })}
        />
      </section>

      <section className="card mb-3" aria-labelledby="editor-meanings">
        <h2 id="editor-meanings" className="muted-label mb-3">
          Meanings and examples
        </h2>
        <MeaningsEditor
          meanings={draft.meanings}
          errors={attempted ? errors : {}}
          onChange={(meanings) => patch({ meanings })}
        />
      </section>

      <div className="sticky bottom-20 z-30 flex gap-2 md:bottom-4">
        <button type="button" className="btn btn-outline flex-1" onClick={() => navigate(from)}>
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

      <Dialog.Root open={confirmDelete} onOpenChange={setConfirmDelete}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
          <Dialog.Content
            role="alertdialog"
            className="fixed left-1/2 top-1/2 z-50 w-[min(420px,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-card border border-border bg-surface p-5 shadow-card focus:outline-none"
          >
            <Dialog.Title className="text-lg font-bold">Delete {draft.lemma}?</Dialog.Title>
            <Dialog.Description className="mt-2 text-base text-muted">
              The word, its meanings and its examples are removed from every section. It cannot be
              undone.
            </Dialog.Description>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                className="btn btn-outline flex-1"
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger flex-1"
                disabled={deleteState.isLoading}
                onClick={() => {
                  void deleteWord(wordId!)
                    .unwrap()
                    .then(() => navigate(from, { replace: true }))
                    .catch(() => setConfirmDelete(false))
                }}
              >
                {deleteState.isLoading ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
