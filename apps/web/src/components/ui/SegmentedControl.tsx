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
      className="inline-flex max-w-full flex-wrap gap-1 rounded-full border border-border/80 bg-surface-2/70 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]"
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
              'relative isolate min-h-9 min-w-max flex-1 whitespace-nowrap rounded-full px-2.5 text-sm font-semibold transition-colors duration-200 sm:px-3.5',
              active ? 'text-on-accent' : 'text-muted hover:text-text',
            ].join(' ')}
          >
            {active && (
              <motion.span
                layoutId={`${group}-highlight`}
                className="absolute inset-0 rounded-full bg-accent shadow-[0_6px_16px_-10px_var(--accent-glow),inset_0_1px_0_rgba(255,255,255,0.22)]"
                transition={{ type: 'spring', stiffness: 480, damping: 38 }}
              />
            )}
            <span className="relative z-10">{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}
