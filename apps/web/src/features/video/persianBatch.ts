import type { CefrLevel, PersianBatchItem } from '@wortschatz/shared'
import { cefrAtLeast, type PersianLevelWrite } from './persianLevels'
import type { PrefetchCandidate } from './prefetchPlan'

/** One accepted batch answer, still tied to the candidate that asked for it. */
export interface AcceptedPersian {
  candidate: PrefetchCandidate
  persian: string
  persianNote: string | null
  lemma: string | null
  formNote: string | null
}

export interface PersianBatchOutcome {
  /** Every estimate seen, including below-level and unknown ones. */
  levels: PersianLevelWrite[]
  /** Answers at or above the requested level, ready for the cache/queue. */
  accepted: AcceptedPersian[]
}

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase('de')
}

/**
 * Pairs batch answers back to their requests and applies the CEFR gate. The
 * worker promises one item per request in order, but a model can still rename
 * or drop an item; matching by normalized selection keeps the rest usable.
 */
export function readPersianBatch(
  batch: PrefetchCandidate[],
  items: PersianBatchItem[],
  minLevel: CefrLevel,
): PersianBatchOutcome {
  const levels: PersianLevelWrite[] = []
  const accepted: AcceptedPersian[] = []
  const used = new Set<number>()

  for (let index = 0; index < batch.length; index += 1) {
    const candidate = batch[index]!
    const wanted = normalize(candidate.selection)
    let itemIndex = index
    if (!items[index] || normalize(items[index]!.selection) !== wanted || used.has(index)) {
      itemIndex = items.findIndex(
        (entry, entryIndex) => !used.has(entryIndex) && normalize(entry.selection) === wanted,
      )
    }
    if (itemIndex < 0 && items.length === batch.length && !used.has(index)) {
      // Same count and same order: the model renamed the selection (often to
      // the separable infinitive) instead of dropping it. Keep the answer
      // under the candidate's tapped surface so the planned tap still hits it.
      const renamed = normalize(items[index]!.selection)
      const belongsToAnother = batch.some(
        (entry, entryIndex) => entryIndex !== index && normalize(entry.selection) === renamed,
      )
      if (!belongsToAnother) itemIndex = index
    }
    if (itemIndex < 0) continue
    used.add(itemIndex)
    const item = items[itemIndex]!
    levels.push({ selection: candidate.selection, level: item.level })
    // The AI level is the gate: below-level and unknown words stay out of the
    // cache and the queue, exactly as the setting promises.
    if (item.level && cefrAtLeast(item.level, minLevel) && item.persian) {
      accepted.push({
        candidate,
        persian: item.persian,
        persianNote: item.persianNote,
        lemma: item.lemma ?? null,
        formNote: item.formNote ?? null,
      })
    }
  }
  return { levels, accepted }
}
