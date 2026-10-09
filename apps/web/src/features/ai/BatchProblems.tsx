import { detailsFor } from '../account/apiError'
import { slotText, type BatchFailure, type InvalidReport } from './batchFetch'

/**
 * Why some words did not come back: one row per failed batch plus one row per
 * rejected model entry, each with its reason. Shown alongside the retry box —
 * never instead of it, and never cleared while misses remain.
 */
export function BatchProblems({
  failures,
  invalid,
  notices,
}: {
  failures: BatchFailure[]
  invalid: InvalidReport[]
  notices: string[]
}) {
  if (failures.length === 0 && invalid.length === 0 && notices.length === 0) return null
  return (
    <div className="mt-3 space-y-2">
      {failures.length > 0 && (
        <details className="rounded-control border border-border bg-surface-2 p-3">
          <summary className="cursor-pointer text-base font-semibold">
            Why {failures.length === 1 ? 'a batch' : `${failures.length} batches`} failed
          </summary>
          <ul className="mt-2 space-y-2">
            {failures.map((failure) => {
              const details = failure.error
                ? detailsFor(failure.error, 'Something went wrong while talking to Gemini.')
                : null
              const slot = slotText(details?.slot ?? failure.slot)
              return (
                <li key={failure.batchIndex} className="text-base">
                  <p>
                    Batch {failure.batchIndex + 1} ({failure.words.length}{' '}
                    {failure.words.length === 1 ? 'word' : 'words'}):{' '}
                    {details ? details.message : 'The model returned no words for this batch.'}
                  </p>
                  {(details?.detail ?? slot) && (
                    <p className="mt-0.5 text-sm text-muted">
                      {[details?.detail, slot].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        </details>
      )}
      {invalid.length > 0 && (
        <details className="rounded-control border border-border bg-surface-2 p-3">
          <summary className="cursor-pointer text-base font-semibold">
            {invalid.length} {invalid.length === 1 ? 'entry' : 'entries'} failed validation
          </summary>
          <ul className="mt-2 space-y-1.5">
            {invalid.map((entry, position) => (
              <li key={`${entry.batchIndex}-${entry.index}-${position}`} className="text-base">
                Batch {entry.batchIndex + 1}, entry {entry.index + 1}
                {entry.lemma ? ` (“${entry.lemma}”)` : ''}: {entry.message}
              </li>
            ))}
          </ul>
        </details>
      )}
      {notices.map((notice, index) => (
        <p key={index} className="text-sm text-muted">
          {notice}
        </p>
      ))}
    </div>
  )
}
