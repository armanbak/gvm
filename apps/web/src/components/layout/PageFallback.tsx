import { Spinner } from '../ui/Spinner'

/** Route-level loading state shown while a lazy chunk downloads. */
export function PageFallback() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center" role="status" aria-live="polite">
      <Spinner />
      <span className="sr-only">Loading…</span>
    </div>
  )
}
