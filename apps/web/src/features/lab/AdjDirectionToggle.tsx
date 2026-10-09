import { motion } from 'framer-motion'
import type { AdjMode } from './labUtils'

interface AdjDirectionToggleProps {
  value: AdjMode
  onChange: (mode: AdjMode) => void
}

const OPTIONS: { value: AdjMode; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'to-adjective', label: '→ Adjective' },
  { value: 'from-adjective', label: 'Adjective →' },
]

/** Segmented direction picker with a shared sliding pill (same spring as nav). */
export function AdjDirectionToggle({ value, onChange }: AdjDirectionToggleProps) {
  return (
    <div
      role="group"
      aria-label="Adjective direction"
      className="inline-flex rounded-control border border-border bg-surface-2 p-1"
    >
      {OPTIONS.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={[
              'relative rounded-control px-3 py-2 text-sm font-semibold transition-colors',
              active ? 'text-accent-strong' : 'text-muted hover:text-text',
            ].join(' ')}
          >
            {active && (
              <motion.span
                layoutId="adj-direction-pill"
                className="absolute inset-0 rounded-control bg-accent-soft"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative">{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}
