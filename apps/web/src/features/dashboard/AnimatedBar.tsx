import { motion, useReducedMotion } from 'framer-motion'

interface AnimatedBarProps {
  /** 0–100 share of known words. */
  value: number
  label: string
}

/**
 * Dual-tone progress bar: the known share fills in green over a track that
 * represents the still-learning remainder, with a subtle travelling shine.
 */
export function AnimatedBar({ value, label }: AnimatedBarProps) {
  const reduceMotion = useReducedMotion()
  const clamped = Math.min(100, Math.max(0, value))

  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-label={label}
      className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-border"
    >
      <motion.div
        className="h-full rounded-full bg-success"
        initial={false}
        animate={{ width: `${clamped}%` }}
        transition={
          reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 90, damping: 22 }
        }
      />
      {!reduceMotion && clamped > 0 && clamped < 100 && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-transparent via-white/50 to-transparent"
          animate={{ x: ['-100%', '400%'] }}
          transition={{ repeat: Infinity, duration: 2.8, ease: 'easeInOut' }}
        />
      )}
    </div>
  )
}
