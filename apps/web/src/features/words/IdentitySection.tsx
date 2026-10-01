import { Sparkle } from '@phosphor-icons/react'
import {
  CEFR_LEVELS,
  KNOWN_STATUS_LABELS,
  KNOWN_STATUSES,
  WORD_TYPE_LABELS,
  WORD_TYPES,
  type Word,
  type WordType,
} from '@wortschatz/shared'
import { SelectField, TextArea, TextField } from '../../components/ui/FormField'
import { AiDialog } from '../ai/AiDialog'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { Toggle } from '../../components/ui/Toggle'
import { type FieldErrors, type WordPatch } from './editorState'

interface IdentitySectionProps {
  draft: Word
  errors: FieldErrors
  attempted: boolean
  aiOpen: boolean
  onAiOpenChange: (open: boolean) => void
  onPatch: (patch: WordPatch) => void
  onChangeType: (type: WordType) => void
  onFill: (word: Word) => void
}

/** What the word is: spelling, type, level, status, star and notes. */
export function IdentitySection({
  draft,
  errors,
  attempted,
  aiOpen,
  onAiOpenChange,
  onPatch,
  onChangeType,
  onFill,
}: IdentitySectionProps) {
  return (
    <>
      <section className="card mb-3 space-y-3" aria-labelledby="editor-identity">
        <h2 id="editor-identity" className="muted-label">
          Identity
        </h2>
        <TextField
          label="Word"
          value={draft.lemma}
          maxLength={120}
          error={attempted ? errors.lemma : undefined}
          onChange={(lemma) => onPatch({ lemma })}
        />
        <button
          type="button"
          className="btn btn-outline w-full"
          disabled={draft.lemma.trim().length === 0}
          onClick={() => onAiOpenChange(true)}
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
            onChange={(type) => onChangeType(type as WordType)}
          />
          <SelectField
            label="CEFR level"
            value={draft.cefrLevel ?? ''}
            error={attempted ? errors.cefrLevel : undefined}
            options={[
              { value: '', label: 'Not set' },
              ...CEFR_LEVELS.map((v) => ({ value: v, label: v })),
            ]}
            onChange={(value) => onPatch({ cefrLevel: (value || null) as Word['cefrLevel'] })}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-md">Learning status</span>
          <SegmentedControl
            name="word-known"
            label="Learning status"
            value={draft.knownStatus}
            options={KNOWN_STATUSES.map((value) => ({ value, label: KNOWN_STATUS_LABELS[value] }))}
            onChange={(knownStatus) => onPatch({ knownStatus })}
          />
        </div>
        <Toggle
          label="Star this word"
          checked={draft.isImportant}
          onChange={(isImportant) => onPatch({ isImportant })}
        />
        <TextArea
          label="Notes"
          rows={3}
          maxLength={2000}
          value={draft.notes ?? ''}
          error={attempted ? errors.notes : undefined}
          onChange={(notes) => onPatch({ notes: notes || null })}
        />
      </section>

      <AiDialog
        open={aiOpen}
        onOpenChange={onAiOpenChange}
        mode="fill"
        initial={draft.lemma}
        initialType={draft.type}
        onFill={onFill}
      />
    </>
  )
}
