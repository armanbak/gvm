import { useId, type ReactNode } from 'react'

interface FieldWrapperProps {
  label: string
  error?: string
  children: (props: { id: string; describedBy?: string }) => ReactNode
}

/**
 * Label + control + error, wired up with `aria-describedby` so screen readers
 * announce validation messages with the field they belong to.
 */
function FieldWrapper({ label, error, children }: FieldWrapperProps) {
  const id = useId()
  const errorId = `${id}-error`
  return (
    <div>
      <label className="muted-label mb-1.5 block" htmlFor={id}>
        {label}
      </label>
      {children({ id, describedBy: error ? errorId : undefined })}
      {error && (
        <p id={errorId} className="mt-1 text-base text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

interface TextFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  placeholder?: string
  maxLength?: number
  type?: string
  inputMode?: 'text' | 'numeric'
}

export function TextField({
  label,
  value,
  onChange,
  error,
  placeholder,
  maxLength,
  type = 'text',
  inputMode,
}: TextFieldProps) {
  return (
    <FieldWrapper label={label} error={error}>
      {({ id, describedBy }) => (
        <input
          id={id}
          type={type}
          inputMode={inputMode}
          className={`field ${error ? 'field-error' : ''}`}
          value={value}
          placeholder={placeholder}
          maxLength={maxLength}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </FieldWrapper>
  )
}

interface TextAreaProps {
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  placeholder?: string
  maxLength?: number
  rows?: number
  persian?: boolean
}

export function TextArea({
  label,
  value,
  onChange,
  error,
  placeholder,
  maxLength,
  rows = 3,
  persian,
}: TextAreaProps) {
  return (
    <FieldWrapper label={label} error={error}>
      {({ id, describedBy }) => (
        <textarea
          id={id}
          rows={rows}
          className={`field resize-y ${persian ? 'fa' : ''} ${error ? 'field-error' : ''}`}
          value={value}
          placeholder={placeholder}
          maxLength={maxLength}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </FieldWrapper>
  )
}

interface SelectFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  error?: string
}

export function SelectField({ label, value, onChange, options, error }: SelectFieldProps) {
  return (
    <FieldWrapper label={label} error={error}>
      {({ id, describedBy }) => (
        <select
          id={id}
          className={`field ${error ? 'field-error' : ''}`}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </FieldWrapper>
  )
}
