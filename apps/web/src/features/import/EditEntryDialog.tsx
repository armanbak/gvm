import { useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from '@phosphor-icons/react'
import {
  CEFR_LEVELS,
  KNOWN_STATUS_LABELS,
  KNOWN_STATUSES,
  WORD_TYPE_LABELS,
  WORD_TYPES,
  entryToWord,
  wordToEntry,
  type ExportEntry,
  type Word,
  type WordType,
} from '@wortschatz/shared'
import { SelectField, TextArea, TextField } from '../../components/ui/FormField'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { Toggle } from '../../components/ui/Toggle'
import { DetailsSection } from '../words/DetailsFields'
import { MeaningsSection } from '../words/MeaningsEditor'
import { changeType, validate, type FieldErrors, type WordPatch } from '../words/editorState'

interface EditEntryDialogProps {
  entry: ExportEntry | null
  onOpenChange: (open: boolean) => void
  onSave: (entry: ExportEntry) => void
}

/** The whole editor in a dialog, so a word can be fixed without leaving the list. */
export function EditEntryDialog({ entry, onOpenChange, onSave }: EditEntryDialogProps) {
  const [draft, setDraft] = useState<Word | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [attempted, setAttempted] = useState(false)

  useEffect(() => {
    setDraft(entry ? entryToWord(entry) : null)
    setErrors({})
    setAttempted(false)
  }, [entry])

  const patch = (next: WordPatch) =>
    setDraft((current) => (current ? ({ ...current, ...next } as Word) : null))

  function save(): void {
    if (!draft) return
    const found = validate(draft)
    setErrors(found)
    setAttempted(true)
    if (Object.keys(found).length > 0) return
    // Keep the file identity when the entry has one, so editing a word does
    // not detach its placements or make two same-lemma rows collide.
    onSave(wordToEntry({ ...draft, ...(entry?.id ? { id: entry.id } : {}) }))
    onOpenChange(false)
  }

  return (
    <Dialog.Root open={entry !== null} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(640px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-card border border-border bg-surface p-5 shadow-card focus:outline-none">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-lg font-bold">
                Edit {entry?.lemma ?? 'word'}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-base text-muted">
                Every field the library keeps. Saving returns you to the review list.
              </Dialog.Description>
            </div>
            <button
              type="button"
              className="icon-btn h-9 w-9 shrink-0"
              aria-label="Close"
              onClick={() => onOpenChange(false)}
            >
              <X size={18} />
            </button>
          </div>

          {draft && (
            <div className="mt-4 space-y-3">
              {attempted && Object.keys(errors).length > 0 && (
                <p
                  role="alert"
                  className="rounded-control border border-danger bg-danger-soft p-3 text-base"
                >
                  Some fields still need attention.
                </p>
              )}

              <section className="card space-y-3">
                <h3 className="muted-label">Identity</h3>
                <TextField
                  label="Word"
                  value={draft.lemma}
                  maxLength={120}
                  error={attempted ? errors.lemma : undefined}
                  onChange={(lemma) => patch({ lemma })}
                />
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
                    ...CEFR_LEVELS.map((value) => ({ value, label: value })),
                  ]}
                  onChange={(value) => patch({ cefrLevel: (value || null) as Word['cefrLevel'] })}
                />
                <SegmentedControl
                  name="edit-known"
                  label="Learning status"
                  value={draft.knownStatus}
                  options={KNOWN_STATUSES.map((value) => ({
                    value,
                    label: KNOWN_STATUS_LABELS[value],
                  }))}
                  onChange={(knownStatus) => patch({ knownStatus })}
                />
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

              <div className="sticky bottom-0 flex gap-2 bg-surface pb-1">
                <button
                  type="button"
                  className="btn btn-outline flex-1"
                  onClick={() => onOpenChange(false)}
                >
                  Cancel
                </button>
                <button type="button" className="btn btn-primary flex-1" onClick={save}>
                  Save
                </button>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
