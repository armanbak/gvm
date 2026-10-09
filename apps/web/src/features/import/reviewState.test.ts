import { describe, expect, it } from 'vitest'
import { entryKey } from '@wortschatz/shared'
import { aiEntry } from '../../test/words'
import {
  buildRows,
  entryMetaChips,
  existingCount,
  mergePlacements,
  mergeReviewRows,
  movePlacements,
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

  it('parks on skip when the new key collides with a different library word', () => {
    const other = aiEntry({ lemma: 'Baum', details: { article: 'der', plural: 'Bäume' } })
    const rows = buildRows([aiEntry()], [{ key: entryKey(other), id: 'w9' }]).map((row) => ({
      ...row,
      choice: 'replace' as const,
      existingId: 'w0',
    }))
    const oldKey = rows[0]!.key
    const next = refreshEntry(rows, oldKey, other, [{ key: entryKey(other), id: 'w9' }])
    // Must not keep `replace` pointed at a word the user never reviewed.
    expect(next[0]?.choice).toBe('skip')
    expect(next[0]?.existingId).toBe('w9')
  })

  it('keeps the choice when the duplicate did not change', () => {
    const duplicate = aiEntry()
    const rows = buildRows([duplicate], [{ key: entryKey(duplicate), id: 'w1' }]).map((row) => ({
      ...row,
      choice: 'keepBoth' as const,
    }))
    const next = refreshEntry(rows, rows[0]!.key, { ...duplicate }, [
      { key: entryKey(duplicate), id: 'w1' },
    ])
    expect(next[0]?.choice).toBe('keepBoth')
    expect(next[0]?.existingId).toBe('w1')
  })
})

describe('placements', () => {
  it('movePlacements carries folders to the new key', () => {
    const from = entryKey(aiEntry())
    const to = entryKey(aiEntry({ lemma: 'Baum' }))
    const prev = { [from]: [{ category: 'Travel', color: 'teal', section: 'Station' }] } as Record<
      string,
      { category: string; color: 'teal'; section: string }[]
    >
    const next = movePlacements(prev, from, to)
    expect(next[from]).toBeUndefined()
    expect(next[to]).toMatchObject([{ category: 'Travel', section: 'Station' }])
  })

  it('mergePlacements folds new file folders into the working copy', () => {
    const key = entryKey(aiEntry())
    const prev = { [key]: [{ category: 'Travel', color: 'teal', section: 'Station' }] } as Record<
      string,
      { category: string; color: 'teal'; section: string }[]
    >
    const next = mergePlacements(prev, {
      [key]: [{ category: 'Travel', color: 'teal', section: 'Station' }],
    })
    expect(next[key]).toHaveLength(1)
  })
})
