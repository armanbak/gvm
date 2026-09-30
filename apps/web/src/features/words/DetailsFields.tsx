import { ARTICLES, AUXILIARIES, PREPOSITION_CASES, REGISTERS, type Word } from '@wortschatz/shared'
import { SelectField, TextArea, TextField } from '../../components/ui/FormField'
import { Toggle } from '../../components/ui/Toggle'
import type { FieldErrors } from './editorState'

interface DetailsFieldsProps {
  word: Word
  errors: FieldErrors
  onChange: (details: Word['details']) => void
}

const toOptions = (values: readonly string[], label = (v: string) => v) =>
  values.map((value) => ({ value, label: label(value) }))

const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

/** The type-specific half of the editor: noun articles, verb forms and so on. */
export function DetailsFields({ word, errors, onChange }: DetailsFieldsProps) {
  if (word.type === 'noun') {
    const details = word.details
    return (
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField
          label="Article"
          value={details.article}
          options={toOptions(ARTICLES)}
          error={errors['details.article']}
          onChange={(article) =>
            onChange({ ...details, article: article as (typeof ARTICLES)[number] })
          }
        />
        <TextField
          label="Plural"
          value={details.plural}
          maxLength={80}
          error={errors['details.plural']}
          onChange={(plural) => onChange({ ...details, plural })}
        />
        <TextField
          label="Genitive"
          value={details.genitive ?? ''}
          maxLength={80}
          error={errors['details.genitive']}
          onChange={(genitive) => onChange({ ...details, genitive: genitive || null })}
        />
      </div>
    )
  }

  if (word.type === 'verb') {
    const details = word.details
    return (
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <TextField
            label="Infinitive"
            value={details.mainVerb}
            maxLength={80}
            error={errors['details.mainVerb']}
            onChange={(mainVerb) => onChange({ ...details, mainVerb })}
          />
          <TextField
            label="Präteritum"
            value={details.praeteritum}
            maxLength={80}
            error={errors['details.praeteritum']}
            onChange={(praeteritum) => onChange({ ...details, praeteritum })}
          />
          <TextField
            label="Partizip II"
            value={details.partizipPerfekt}
            maxLength={80}
            error={errors['details.partizipPerfekt']}
            onChange={(partizipPerfekt) => onChange({ ...details, partizipPerfekt })}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label="Auxiliary"
            value={details.auxiliary}
            options={toOptions(AUXILIARIES, titleCase)}
            error={errors['details.auxiliary']}
            onChange={(auxiliary) =>
              onChange({ ...details, auxiliary: auxiliary as (typeof AUXILIARIES)[number] })
            }
          />
          <div className="space-y-2">
            <Toggle
              label="Separable prefix"
              checked={details.isSeparable}
              onChange={(isSeparable) => onChange({ ...details, isSeparable })}
            />
            <Toggle
              label="Reflexive verb"
              checked={details.isReflexive}
              onChange={(isReflexive) => onChange({ ...details, isReflexive, reflexiveCase: null })}
            />
            {details.isReflexive && (
              <SelectField
                label="Reflexive case"
                value={details.reflexiveCase ?? ''}
                options={[
                  { value: '', label: 'Not set' },
                  ...toOptions(PREPOSITION_CASES, titleCase),
                ]}
                error={errors['details.reflexiveCase']}
                onChange={(reflexiveCase) =>
                  onChange({
                    ...details,
                    reflexiveCase: (reflexiveCase || null) as
                      (typeof PREPOSITION_CASES)[number] | null,
                  })
                }
              />
            )}
          </div>
        </div>
      </div>
    )
  }

  if (word.type === 'adjective') {
    const details = word.details
    return (
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField
          label="Comparative"
          value={details.comparative ?? ''}
          maxLength={80}
          error={errors['details.comparative']}
          onChange={(comparative) => onChange({ ...details, comparative: comparative || null })}
        />
        <TextField
          label="Superlative"
          value={details.superlative ?? ''}
          maxLength={80}
          error={errors['details.superlative']}
          onChange={(superlative) => onChange({ ...details, superlative: superlative || null })}
        />
        <TextField
          label="Opposite"
          value={details.opposite ?? ''}
          maxLength={80}
          error={errors['details.opposite']}
          onChange={(opposite) => onChange({ ...details, opposite: opposite || null })}
        />
      </div>
    )
  }

  const details = word.details
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <SelectField
        label="Register"
        value={details.register}
        options={toOptions(REGISTERS, titleCase)}
        error={errors['details.register']}
        onChange={(register) =>
          onChange({ ...details, register: register as (typeof REGISTERS)[number] })
        }
      />
      <TextArea
        label="Usage note"
        value={details.usageNote ?? ''}
        maxLength={300}
        rows={2}
        error={errors['details.usageNote']}
        onChange={(usageNote) => onChange({ ...details, usageNote: usageNote || null })}
      />
    </div>
  )
}

interface EditorSectionProps {
  word: Word
  errors: FieldErrors
  attempted: boolean
  onChange: (details: Word['details']) => void
}

/** The Grammar card: the section title lives with the fields it labels. */
export function DetailsSection({ word, errors, attempted, onChange }: EditorSectionProps) {
  return (
    <section className="card mb-3 space-y-3" aria-labelledby="editor-details">
      <h2 id="editor-details" className="muted-label">
        Grammar
      </h2>
      <DetailsFields
        word={word}
        errors={attempted ? errors : {}}
        onChange={(details) => onChange(details)}
      />
    </section>
  )
}
