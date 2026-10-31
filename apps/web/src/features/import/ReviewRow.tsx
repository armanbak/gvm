import { useId, useState } from 'react'
import { CaretDown, WarningCircle } from '@phosphor-icons/react'
import {
  WORD_TYPE_LABELS,
  type ExportEntry,
  type ImportChoice,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { messageFor } from '../account/apiError'
import { articleClass } from '../../lib/article'
import { useGenerateWordsMutation } from '../api/apiSlice'
import {
  entryMetaChips,
  mainMeaning,
  withMainMeaning,
  type DuplicateChoice,
  type ReviewRow,
} from './reviewState'

export const DUPLICATE_CHOICES: { value: DuplicateChoice; label: string }[] = [
  { value: 'skip', label: 'Skip' },
  { value: 'keepBoth', label: 'Keep both' },
  { value: 'replace', label: 'Replace existing' },
  { value: 'linkOnly', label: 'Add to section only' },
]

const CHOICES: { value: ImportChoice; label: string }[] = DUPLICATE_CHOICES

function button(label: string, onClick: () => void, busy: boolean) {
  return (
    <button
      type="button"
      className="btn btn-ghost min-h-9 shrink-0 px-2 text-sm"
      disabled={busy}
      onClick={onClick}
    >
      {label}
    </button>
  )
}

interface ReviewRowProps {
  row: ReviewRow
  onSelected: (selected: boolean) => void
  onChoice: (choice: ImportChoice) => void
  onEntry: (entry: ExportEntry) => void
  onEdit: () => void
}

/** One reviewed word: identity, the main meaning, its duplicate choice, AI help. */
export function ReviewRowItem({ row, onSelected, onChoice, onEntry, onEdit }: ReviewRowProps) {
  const model = useAppSelector((state) => state.settings.defaultModel)
  const [generate, generateState] = useGenerateWordsMutation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A flagged word starts open so the problem is visible without a tap.
  const [expanded, setExpanded] = useState(row.entry.needsReview)
  const choicesId = useId()
  const article = row.entry.type === 'noun' ? row.entry.details.article : null
  const metaChips = entryMetaChips(row.entry)

  async function runAI(task: 'regenerate' | 'verify'): Promise<void> {
    setError(null)
    setBusy(true)
    try {
      const answer = await generate({
        task,
        model,
        lemma: row.entry.lemma,
        type: row.entry.type,
        ...(task === 'verify' ? { entries: [row.entry] } : {}),
      }).unwrap()
      const first = answer.words[0]
      if (!first) {
        setError('Nothing came back for that word.')
        return
      }
      onEntry({
        ...first,
        ...(row.entry.id ? { id: row.entry.id } : {}),
        isImportant: row.entry.isImportant,
        knownStatus: row.entry.knownStatus,
        notes: row.entry.notes,
      })
    } catch (err) {
      setError(messageFor(err, 'That did not work. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="card p-3" data-selectable>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4"
          aria-label={`Include ${row.entry.lemma}`}
          checked={row.selected}
          onChange={(event) => onSelected(event.target.checked)}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-md font-semibold">{row.entry.lemma}</span>
            <span className="chip">{WORD_TYPE_LABELS[row.entry.type]}</span>
            {article && <span className={`chip ${articleClass(article, 'badge')}`}>{article}</span>}
            {row.entry.needsReview && <span className="chip text-danger">Check this one</span>}
            {row.existingId && <span className="chip">Already in your library</span>}
          </div>

          <input
            className="field mt-2"
            aria-label={`Main meaning for ${row.entry.lemma}`}
            value={mainMeaning(row.entry)}
            onChange={(event) => onEntry(withMainMeaning(row.entry, event.target.value))}
          />

          {row.existingId && (
            <div className="mt-2">
              <label className="muted-label mb-1 block" htmlFor={choicesId}>
                What should happen to the copy
              </label>
              <select
                id={choicesId}
                className="field"
                value={row.choice}
                onChange={(event) => onChoice(event.target.value as ImportChoice)}
              >
                {CHOICES.map((choice) => (
                  <option key={choice.value} value={choice.value}>
                    {choice.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="mt-2 flex flex-wrap gap-1">
            <button
              type="button"
              aria-expanded={expanded}
              className="btn btn-ghost min-h-9 shrink-0 px-2 text-sm"
              onClick={() => setExpanded((value) => !value)}
            >
              <CaretDown
                size={16}
                weight="bold"
                className={`transition-transform ${expanded ? 'rotate-180' : ''}`}
              />
              Details
            </button>
            {button('Edit all fields', onEdit, busy)}
            {button('Regenerate this word', () => void runAI('regenerate'), busy)}
            {button('Proof-read with AI', () => void runAI('verify'), busy)}
          </div>

          {expanded && (
            <div className="mt-2 space-y-2 rounded-control border border-border bg-surface-2 p-3">
              {metaChips.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {metaChips.map((chip) => (
                    <span key={chip} className="chip border border-border bg-surface text-muted">
                      {chip}
                    </span>
                  ))}
                </div>
              )}
              <ul className="space-y-1.5">
                {row.entry.meanings.map((meaning, index) => (
                  <li key={index} className="text-sm leading-relaxed">
                    <span className="font-semibold text-muted">{index + 1}. </span>
                    <span dir="auto" lang="fa">
                      {meaning.persian}
                    </span>{' '}
                    <span className="text-muted">— {meaning.germanExplanation}</span>
                    {meaning.isMain && row.entry.meanings.length > 1 && (
                      <span className="chip ml-1 border border-border bg-surface">Main</span>
                    )}
                    {meaning.preposition && (
                      <span className="chip ml-1 border border-border bg-surface text-muted">
                        {meaning.preposition} +{' '}
                        {meaning.prepositionCase === 'dativ' ? 'Dat.' : 'Akk.'}
                      </span>
                    )}
                    {meaning.persianNote && (
                      <span dir="rtl" lang="fa" className="block text-muted">
                        {meaning.persianNote}
                      </span>
                    )}
                    {(meaning.similarWords ?? []).length > 0 && (
                      <span className="block text-muted">
                        ≠ {(meaning.similarWords ?? []).map((similar) => similar.word).join(', ')}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              {row.entry.needsReview && row.entry.reviewNote && (
                <p className="flex items-start gap-2 rounded-control bg-amber-500/10 px-2 py-1.5 text-sm text-amber-700 dark:text-amber-400">
                  <WarningCircle size={16} className="mt-0.5 shrink-0" />
                  {row.entry.reviewNote}
                </p>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="field-error mt-1">
              {error}
            </p>
          )}
          {busy && generateState.isLoading && <span className="sr-only">Working…</span>}
        </div>
      </div>
    </li>
  )
}
