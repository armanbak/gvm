import { Plus, Star, Trash } from '@phosphor-icons/react'
import { PREPOSITION_CASES, type Example, type Meaning, type SimilarWord } from '@wortschatz/shared'
import { SelectField, TextArea, TextField } from '../../components/ui/FormField'
import { newMeaning, type FieldErrors } from './editorState'

interface MeaningsEditorProps {
  meanings: Meaning[]
  errors: FieldErrors
  onChange: (meanings: Meaning[]) => void
}

const MAX_MEANINGS = 6
const MAX_EXAMPLES = 8
const MAX_SIMILAR = 3

const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

function ExamplesEditor({
  meaningIndex,
  examples,
  errors,
  onChange,
}: {
  meaningIndex: number
  examples: Example[]
  errors: FieldErrors
  onChange: (examples: Example[]) => void
}) {
  const update = (index: number, patch: Partial<Example>) =>
    onChange(examples.map((example, i) => (i === index ? { ...example, ...patch } : example)))

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="muted-label">Examples</span>
        <button
          type="button"
          className="btn btn-ghost min-h-9 px-2 text-sm"
          onClick={() => onChange([...examples, { german: '' }])}
          disabled={examples.length >= MAX_EXAMPLES}
        >
          <Plus size={16} weight="bold" />
          Add example
        </button>
      </div>

      <ul className="space-y-2">
        {examples.map((example, index) => (
          <li
            key={index}
            className="grid gap-2 rounded-control border border-border bg-surface-2 p-2 sm:grid-cols-[1fr_auto]"
          >
            <TextField
              label={`German example ${index + 1}`}
              value={example.german}
              maxLength={300}
              error={errors[`meanings.${meaningIndex}.examples.${index}.german`]}
              onChange={(german) => update(index, { german })}
            />
            <button
              type="button"
              className="icon-btn self-end"
              aria-label={`Remove example ${index + 1}`}
              disabled={examples.length <= 2}
              onClick={() => onChange(examples.filter((_, i) => i !== index))}
            >
              <Trash size={18} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Confusable close words with their Persian difference ("Don't confuse with"). */
function SimilarWordsEditor({
  meaningIndex,
  similarWords,
  errors,
  onChange,
}: {
  meaningIndex: number
  similarWords: SimilarWord[]
  errors: FieldErrors
  onChange: (similarWords: SimilarWord[]) => void
}) {
  const update = (index: number, patch: Partial<SimilarWord>) =>
    onChange(similarWords.map((similar, i) => (i === index ? { ...similar, ...patch } : similar)))

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="muted-label">Don’t confuse with</span>
        <button
          type="button"
          className="btn btn-ghost min-h-9 px-2 text-sm"
          onClick={() => onChange([...similarWords, { word: '', differenceFa: '' }])}
          disabled={similarWords.length >= MAX_SIMILAR}
        >
          <Plus size={16} weight="bold" />
          Add similar word
        </button>
      </div>

      <ul className="space-y-2">
        {similarWords.map((similar, index) => (
          <li
            key={index}
            className="grid gap-2 rounded-control border border-border bg-surface-2 p-2 sm:grid-cols-[1fr_auto]"
          >
            <div className="space-y-2">
              <TextField
                label={`Similar German word ${index + 1}`}
                value={similar.word}
                maxLength={60}
                error={errors[`meanings.${meaningIndex}.similarWords.${index}.word`]}
                onChange={(word) => update(index, { word })}
              />
              <TextArea
                label="Difference in Persian"
                persian
                rows={2}
                maxLength={600}
                value={similar.differenceFa}
                error={errors[`meanings.${meaningIndex}.similarWords.${index}.differenceFa`]}
                onChange={(differenceFa) => update(index, { differenceFa })}
              />
            </div>
            <button
              type="button"
              className="icon-btn self-end"
              aria-label={`Remove similar word ${index + 1}`}
              onClick={() => onChange(similarWords.filter((_, i) => i !== index))}
            >
              <Trash size={18} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Meaning rows with the main-meaning picker and their example sentences. */
export function MeaningsEditor({ meanings, errors, onChange }: MeaningsEditorProps) {
  const update = (index: number, patch: Partial<Meaning>) =>
    onChange(meanings.map((meaning, i) => (i === index ? { ...meaning, ...patch } : meaning)))

  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {meanings.map((meaning, index) => {
          const prefix = `meanings.${index}`
          const makeMain = () => onChange(meanings.map((m, i) => ({ ...m, isMain: i === index })))

          return (
            <li key={index} className="card space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  className="chip min-h-9 border px-3 text-sm"
                  aria-pressed={meaning.isMain}
                  onClick={makeMain}
                  style={
                    meaning.isMain
                      ? {
                          borderColor: 'transparent',
                          background: 'var(--accent-soft)',
                          color: 'var(--accent-strong)',
                        }
                      : undefined
                  }
                >
                  <Star size={14} weight={meaning.isMain ? 'fill' : 'regular'} />
                  {meaning.isMain ? 'Main meaning' : 'Make main'}
                </button>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted">Meaning {index + 1}</span>
                  {meanings.length > 1 && (
                    <button
                      type="button"
                      className="icon-btn h-9 w-9"
                      aria-label={`Remove meaning ${index + 1}`}
                      onClick={() => {
                        const [first, ...rest] = meanings.filter((_, i) => i !== index)
                        if (!first) return
                        const hasMain = [first, ...rest].some((m) => m.isMain)
                        onChange(hasMain ? [first, ...rest] : [{ ...first, isMain: true }, ...rest])
                      }}
                    >
                      <Trash size={18} />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <TextArea
                  label="Persian meaning"
                  persian
                  rows={2}
                  maxLength={300}
                  value={meaning.persian}
                  error={errors[`${prefix}.persian`]}
                  onChange={(persian) => update(index, { persian })}
                />
                <TextArea
                  label="German explanation"
                  rows={2}
                  maxLength={600}
                  value={meaning.germanExplanation}
                  error={errors[`${prefix}.germanExplanation`]}
                  onChange={(germanExplanation) => update(index, { germanExplanation })}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <TextField
                  label="Preposition (optional)"
                  maxLength={30}
                  value={meaning.preposition ?? ''}
                  error={errors[`${prefix}.preposition`]}
                  onChange={(preposition) =>
                    update(index, {
                      preposition: preposition || null,
                      prepositionCase: preposition ? meaning.prepositionCase : null,
                    })
                  }
                />
                {meaning.preposition && (
                  <SelectField
                    label="Case"
                    value={meaning.prepositionCase ?? ''}
                    error={errors[`${prefix}.prepositionCase`]}
                    options={[
                      { value: '', label: 'Choose a case' },
                      ...PREPOSITION_CASES.map((value) => ({ value, label: titleCase(value) })),
                    ]}
                    onChange={(value) =>
                      update(index, {
                        prepositionCase: (value || null) as
                          (typeof PREPOSITION_CASES)[number] | null,
                      })
                    }
                  />
                )}
              </div>

              <ExamplesEditor
                meaningIndex={index}
                examples={meaning.examples}
                errors={errors}
                onChange={(examples) => update(index, { examples })}
              />

              <SimilarWordsEditor
                meaningIndex={index}
                similarWords={meaning.similarWords}
                errors={errors}
                onChange={(similarWords) => update(index, { similarWords })}
              />
            </li>
          )
        })}
      </ul>

      <button
        type="button"
        className="btn btn-outline w-full"
        disabled={meanings.length >= MAX_MEANINGS}
        onClick={() => onChange([...meanings, newMeaning(false)])}
      >
        <Plus size={18} weight="bold" />
        Add meaning
      </button>
    </div>
  )
}

interface MeaningsSectionProps {
  meanings: Meaning[]
  errors: FieldErrors
  attempted: boolean
  onChange: (meanings: Meaning[]) => void
}

/** The card around the meanings list, titled where the content lives. */
export function MeaningsSection({ meanings, errors, attempted, onChange }: MeaningsSectionProps) {
  return (
    <section className="card mb-3" aria-labelledby="editor-meanings">
      <h2 id="editor-meanings" className="muted-label mb-3">
        Meanings and examples
      </h2>
      <MeaningsEditor meanings={meanings} errors={attempted ? errors : {}} onChange={onChange} />
    </section>
  )
}
