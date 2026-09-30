import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Sparkle, Trash } from '@phosphor-icons/react'
import {
  CEFR_LEVELS,
  KNOWN_STATUS_LABELS,
  KNOWN_STATUSES,
  WORD_TYPE_LABELS,
  WORD_TYPES,
  type Word,
  type WordType,
} from '@wortschatz/shared'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { SelectField, TextArea, TextField } from '../../components/ui/FormField'
import { PageHeader } from '../../components/ui/PageHeader'
import { AiDialog } from '../ai/AiDialog'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { Toggle } from '../../components/ui/Toggle'
import {
  useCreateWordMutation,
  useDeleteWordMutation,
  useGetWordQuery,
  useUpdateWordMutation,
} from '../api/apiSlice'
import { DetailsSection } from './DetailsFields'
import { MeaningsSection } from './MeaningsEditor'
import {
  changeType,
  isDirty,
  newDraft,
  validate,
  type FieldErrors,
  type WordPatch,
} from './editorState'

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
        <button
          type="button"
          className="btn btn-outline w-full"
          disabled={draft.lemma.trim().length === 0}
          onClick={() => setAiOpen(true)}
        >
          <Sparkle size={18} weight="bold" />
          Generate this entry with AI
        </button>
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label="Type"
            value={draft.type}
            error={attempted ? errors.type : undefined}
            options={WORD_TYPES.map((value) => ({ value, label: WORD_TYPE_LABELS[value] }))}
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
            options={KNOWN_STATUSES.map((value) => ({ value, label: KNOWN_STATUS_LABELS[value] }))}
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

      <AiDialog
        open={aiOpen}
        onOpenChange={setAiOpen}
        mode="fill"
        initial={draft.lemma}
        initialType={draft.type}
        onFill={(word) => setDraft(word)}
      />

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${draft.lemma}?`}
        description="The word, its meanings and its examples are removed from every section. It cannot be undone."
        confirmLabel="Delete"
        busy={deleteState.isLoading}
        onOpenChange={setConfirmDelete}
        onConfirm={() => {
          void deleteWord(wordId!)
            .unwrap()
            .then(() => navigate(from, { replace: true }))
            .catch(() => setConfirmDelete(false))
        }}
      />
    </>
  )
}
