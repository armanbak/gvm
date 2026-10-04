import { describe, expect, it } from 'vitest'
import { entryKey } from '@wortschatz/shared'
import { aiEntry } from '../../test/words'
import {
  buildRows,
  entryMetaChips,
  existingCount,
  mergeReviewRows,
  refreshEntry,
  setChoiceForExisting,
  type ReviewRow,
} from './reviewState'

function verbEntry() {
  return aiEntry({
    lemma: 'warten',
    type: 'verb',
    cefrLevel: 'A2',
    details: {
      mainVerb: 'warten',
      praeteritum: 'wartete',
      partizipPerfekt: 'gewartet',
      auxiliary: 'haben',
      isReflexive: false,
      reflexiveCase: null,
      isSeparable: false,
    },
  })
}

describe('reviewState duplicates', () => {
  it('starts duplicates on skip and counts them', () => {
    const rows = buildRows(
      [aiEntry(), aiEntry({ lemma: 'Haus', details: { article: 'das', plural: 'Häuser' } })],
      [{ key: entryKey(aiEntry()), id: 'w1' }],
    )
    expect(existingCount(rows)).toBe(1)
    expect(rows[0]).toMatchObject({ choice: 'skip' })
    expect(rows[1]).toMatchObject({ choice: 'add' })
  })

  it('applies a bulk choice to duplicates only', () => {
    const rows: ReviewRow[] = buildRows([aiEntry(), verbEntry()], [
      { key: entryKey(aiEntry()), id: 'w1' },
    ])
    const next = setChoiceForExisting(rows, 'replace')
    expect(next[0]?.choice).toBe('replace')
    // A new word is never a duplicate, so it keeps `add`.
    expect(next[1]?.choice).toBe('add')
  })
})

describe('entryMetaChips', () => {
  it('summarises a noun with its plural', () => {
    expect(entryMetaChips(aiEntry())).toContain('Plural: Bahnhöfe')
    expect(entryMetaChips(aiEntry())).toContain('A1')
  })

  it('summarises a verb with its principal parts', () => {
    const chips = entryMetaChips(verbEntry())
    expect(chips).toContain('Präteritum: wartete')
    expect(chips).toContain('Partizip II: haben gewartet')
  })
})

describe('mergeReviewRows', () => {
  it('keeps reviewed rows and appends only new keys on retry', () => {
    const first = [aiEntry()]
    const prev = buildRows(first, []).map((row) => ({ ...row, selected: false }))
    const retry = [aiEntry(), aiEntry({ lemma: 'Baum', details: { article: 'der', plural: 'Bäume' } })]
    const merged = mergeReviewRows(prev, retry, [])
    expect(merged).toHaveLength(2)
    // The already-reviewed row keeps its checkbox state.
    expect(merged[0]).toMatchObject({ selected: false })
    expect(merged[1]?.entry.lemma).toBe('Baum')
  })
})

describe('refreshEntry', () => {
  it('re-derives the row key when a regenerate changes the lemma', () => {
    const rows = buildRows([aiEntry()], [])
    const oldKey = rows[0]!.key
    const next = refreshEntry(rows, oldKey, aiEntry({ lemma: 'Baum' }), [])
    expect(next[0]?.entry.lemma).toBe('Baum')
    expect(next[0]?.key).toBe(entryKey(aiEntry({ lemma: 'Baum' })))
    expect(next[0]?.choice).toBe('add')
  })
})
