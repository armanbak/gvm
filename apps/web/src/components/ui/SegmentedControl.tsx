import { motion } from 'framer-motion'
import { useId } from 'react'

export interface SegmentOption<T extends string> {
  value: T
  label: string
}

interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  label: string
  /** Id used by the sliding highlight so two controls on a page do not collide. */
  name?: string
}

/**
 * Accessible radio group styled as a pill with a sliding highlight. Used for the
 * theme switch, filters and quiz scope selectors.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  name,
}: SegmentedControlProps<T>) {
  const autoId = useId()
  const group = name ?? autoId
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex max-w-full flex-wrap gap-1 rounded-control border border-border bg-surface-2/80 p-1 shadow-[inset_0_1px_2px_rgba(20,22,30,0.04)]"
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            data-testid={`${group}-${option.value}`}
            onClick={() => onChange(option.value)}
            className={[
              'relative min-h-9 min-w-max flex-1 whitespace-nowrap rounded-[9px] px-3 text-sm font-semibold transition-colors',
              active ? 'text-accent-strong' : 'text-muted hover:text-text',
            ].join(' ')}
          >
            {active && (
              <motion.span
                layoutId={`${group}-highlight`}
                className="absolute inset-0 -z-10 rounded-[9px] border border-accent/15 bg-surface shadow-card"
                transition={{ type: 'spring', stiffness: 480, damping: 38 }}
              />
            )}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
