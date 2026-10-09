import { motion, useReducedMotion } from 'framer-motion'

interface AiLoadingSkeletonProps {
  done: number
  total: number
  waitSeconds: number | null
}

/**
 * Fancy loading state for batched AI runs: determinate progress bar plus
 * shimmering entry skeletons. Still a single `role="status"` live region so
 * screen readers hear the batch progress. Motion is disabled when the user
 * prefers reduced motion.
 */
export function AiLoadingSkeleton({ done, total, waitSeconds }: AiLoadingSkeletonProps) {
  const reduceMotion = useReducedMotion()
  const safeTotal = Math.max(1, total)
  const percent = Math.min(100, Math.round(((Math.min(done, safeTotal) + 1) / safeTotal) * 100))
  const label =
    waitSeconds !== null
      ? `Key limit hit — continuing in ${waitSeconds}s…`
      : `Batch ${Math.min(done + 1, safeTotal)} of ${safeTotal}…`

  return (
    <div className="mt-3 space-y-3" role="status" aria-label={label}>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-base text-muted">
          <span>{label}</span>
          <span aria-hidden="true">{percent}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-surface-2">
          {reduceMotion ? (
            <div className="h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
          ) : (
            <motion.div
              className="h-full rounded-full bg-accent"
              initial={false}
              animate={{ width: `${percent}%` }}
              transition={{ type: 'spring', stiffness: 160, damping: 24 }}
            />
          )}
        </div>
      </div>

      <ul className="space-y-2" aria-hidden="true">
        {[0, 1].map((skeleton) => (
          <li key={skeleton} className="card space-y-2">
            <div
              className={
                reduceMotion
                  ? 'h-5 w-2/5 rounded-control bg-surface-2'
                  : 'h-5 w-2/5 animate-pulse rounded-control bg-surface-2'
              }
            />
            <div
              className={
                reduceMotion
                  ? 'h-4 w-full rounded-control bg-surface-2'
                  : 'h-4 w-full animate-pulse rounded-control bg-surface-2'
              }
            />
            <div
              className={
                reduceMotion
                  ? 'h-4 w-3/4 rounded-control bg-surface-2'
                  : 'h-4 w-3/4 animate-pulse rounded-control bg-surface-2'
              }
            />
          </li>
        ))}
      </ul>
    </div>
  )
}
