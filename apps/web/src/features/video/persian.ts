import { detailsFor, slotText, statusOf } from '../account/apiError'

/**
 * One instant-Persian answer: the contextual meaning plus a short Persian
 * explanation of that meaning in the sentence, or why it missed. Every answer
 * also names the recognised unit (separable infinitive, fixed-preposition
 * phrase or idiom) when it differs from the tapped selection.
 */
export interface PersianResult {
  persian: string | null
  persianNote: string | null
  /** Recognised unit: separable infinitive, preposition phrase or idiom. */
  lemma?: string | null
  /** Short Persian note about a split verb, fixed preposition or phrase. */
  formNote?: string | null
  error: string | null
  /** Where an instant answer came from; absent for errors/empty answers. */
  source?: 'library' | 'ai'
}

/**
 * Turns a failed `meaning_for_selection` call into a bubble-sized reason.
 * Rate limits name their wait; offline states say so; server messages win.
 */
export function persianErrorMessage(error: unknown): string {
  if (statusOf(error) === 'FETCH_ERROR') return 'Could not reach the server. Check your connection.'
  const details = detailsFor(error, '')
  if (details.code === 'rate_limited') {
    const wait = details.retryAfterSeconds
    return Number.isFinite(wait)
      ? `Too many lookups — try again in ${Math.max(1, Math.ceil(wait as number))}s.`
      : 'Too many lookups — wait a moment and retry.'
  }
  const slot = slotText(details.slot)
  if (details.message) return slot ? `${details.message} (${slot}.)` : details.message
  return 'That did not work. Check your connection and retry.'
}

/** The model answered but carried no usable Persian meaning. */
export function emptyPersianResult(): PersianResult {
  return { persian: null, persianNote: null, error: 'Nothing came back for this word.' }
}
