import { describe, expect, it } from 'vitest'
import { entryFileKey, entryKey } from '@wortschatz/shared'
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
  toItems,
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
  it('gives two words that share a lemma their own row', () => {
    const rows = buildRows(
      [aiEntry(), aiEntry({ notes: 'another sense' })],
      [{ key: entryKey(aiEntry()), id: 'w1' }],
    )
    expect(rows).toHaveLength(2)
    expect(rows[0]?.key).not.toBe(rows[1]?.key)
    expect(existingCount(rows)).toBe(2)
  })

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

  it('appends a second sense even when the first shares its lemma', () => {
    const first = aiEntry()
    const second = aiEntry({ notes: 'another sense' })
    const prev = buildRows([first], [])
    const merged = mergeReviewRows(prev, [first, second], [])
    expect(merged).toHaveLength(2)
    expect(merged[1]?.entry.notes).toBe('another sense')
  })
})

describe('refreshEntry', () => {
  it('keeps the row key stable when a regenerate changes the lemma', () => {
    const rows = buildRows([aiEntry()], [])
    const oldKey = rows[0]!.key
    const next = refreshEntry(rows, oldKey, aiEntry({ lemma: 'Baum' }), [])
    expect(next[0]?.entry.lemma).toBe('Baum')
    // The row is remounted by key while the reader types; file identity moves
    // separately, through movePlacements.
    expect(next[0]?.key).toBe(oldKey)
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
  it('movePlacements carries folders to the new file key', () => {
    const fromEntry = aiEntry()
    const toEntry = aiEntry({ lemma: 'Baum' })
    const from = entryFileKey(fromEntry)
    const to = entryFileKey(toEntry)
    const prev = { [from]: [{ category: 'Travel', color: 'teal', section: 'Station' }] } as Record<
      string,
      { category: string; color: 'teal'; section: string }[]
    >
    const next = movePlacements(prev, from, to)
    expect(next[from]).toBeUndefined()
    expect(next[to]).toMatchObject([{ category: 'Travel', section: 'Station' }])
  })

  it('mergePlacements folds new file folders into the working copy', () => {
    const key = entryFileKey(aiEntry())
    const prev = { [key]: [{ category: 'Travel', color: 'teal', section: 'Station' }] } as Record<
      string,
      { category: string; color: 'teal'; section: string }[]
    >
    const next = mergePlacements(prev, {
      [key]: [{ category: 'Travel', color: 'teal', section: 'Station' }],
    })
    expect(next[key]).toHaveLength(1)
  })

  it('keeps placements attached when an edit changes the lemma', () => {
    const entry = aiEntry()
    const edited = aiEntry({ lemma: 'Baum' })
    const placement = { category: 'Travel', color: 'teal' as const, section: 'Station' }
    const rows = buildRows([entry], [])
    const placements = { [entryFileKey(entry)]: [placement] }

    const nextRows = refreshEntry(rows, rows[0]!.key, edited, [])
    const nextPlacements = movePlacements(placements, entryFileKey(entry), entryFileKey(edited))

    expect(toItems(nextRows, nextPlacements)).toMatchObject([
      { entry: { lemma: 'Baum' }, placements: [placement] },
    ])
  })
})
