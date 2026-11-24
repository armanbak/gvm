import { describe, expect, it } from 'vitest'
import type { PersianBatchItem } from '@wortschatz/shared'
import { readPersianBatch } from './persianBatch'
import type { PrefetchCandidate } from './prefetchPlan'
import { persianCacheKey } from './persianCache'

function candidate(selection: string): PrefetchCandidate {
  const sentence = 'Ich fange morgen an'
  return {
    selection,
    surface: selection,
    sentence,
    cue: 'Ich fange morgen an',
    key: persianCacheKey(selection, sentence),
  }
}

function item(selection: string, persian: string): PersianBatchItem {
  return {
    selection,
    level: 'A2',
    persian,
    persianNote: null,
    lemma: null,
    formNote: null,
  }
}

describe('readPersianBatch', () => {
  it('keeps a renamed answer under the tapped surface form', () => {
    const outcome = readPersianBatch([candidate('fange')], [item('anfangen', 'شروع کردن')], 'A1')

    expect(outcome.levels).toEqual([{ selection: 'fange', level: 'A2' }])
    expect(outcome.accepted).toHaveLength(1)
    expect(outcome.accepted[0]?.candidate.selection).toBe('fange')
    expect(outcome.accepted[0]?.persian).toBe('شروع کردن')
  })

  it('does not pair a renamed item with the wrong candidate', () => {
    const outcome = readPersianBatch(
      [candidate('fange'), candidate('Bank')],
      [item('Bank', 'بانک'), item('anfangen', 'شروع کردن')],
      'A1',
    )

    expect(outcome.accepted.map((entry) => entry.candidate.selection)).toEqual(['Bank'])
    expect(outcome.accepted[0]?.persian).toBe('بانک')
  })
})
