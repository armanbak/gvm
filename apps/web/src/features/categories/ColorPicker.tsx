import { CATEGORY_COLOR_KEYS, type CategoryColor } from '@wortschatz/shared'

interface ColorPickerProps {
  value: CategoryColor
  onChange: (color: CategoryColor) => void
  label: string
}

/** Eight preset swatches; each button carries the `data-cat` the tokens read. */
export function ColorPicker({ value, onChange, label }: ColorPickerProps) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {CATEGORY_COLOR_KEYS.map((key) => {
        const active = key === value
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={key}
            data-cat={key}
            className={[
              'h-8 w-8 rounded-full border-2 transition-transform',
              active ? 'border-text scale-110' : 'border-transparent hover:scale-105',
            ].join(' ')}
            style={{ backgroundColor: 'var(--cat)' }}
            onClick={() => onChange(key)}
          />
        )
      })}
    </div>
  )
}
