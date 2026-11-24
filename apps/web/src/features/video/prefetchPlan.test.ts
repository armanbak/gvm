import { describe, expect, it } from 'vitest'
import type { CaptionCue } from '@wortschatz/shared'
import { planPrefetchWords } from './prefetchPlan'

const CUES: CaptionCue[] = [
  { start: 0, end: 4, text: 'Ich fange morgen an' },
  { start: 5, end: 9, text: 'Die Bank ist aus Holz' },
  { start: 10, end: 14, text: 'Der Morgen ist schön' },
  { start: 200, end: 204, text: 'Der weit entfernte Bahnhof' },
]

describe('planPrefetchWords', () => {
  it('plans words from the current cue inside the lookahead window only', () => {
    const planned = planPrefetchWords({
      cues: CUES,
      time: 0,
      lookaheadMinutes: 1,
      minLevel: 'B1',
      levelOf: () => undefined,
    })
    expect(planned.map((word) => word.selection)).toContain('Bank')
    expect(planned.map((word) => word.selection)).toContain('Holz')
    expect(planned.map((word) => word.selection)).not.toContain('Bahnhof')
  })

  it('keeps the tapped surface form and carries the tap sentence', () => {
    const planned = planPrefetchWords({
      cues: CUES,
      time: 0,
      lookaheadMinutes: 1,
      minLevel: 'A1',
      levelOf: () => undefined,
    })
    const fange = planned.find((word) => word.selection === 'fange')
    expect(fange).toBeDefined()
    expect(fange?.surface).toBe('fange')
    expect(fange?.sentence).toContain('Ich fange morgen an')
    expect(planned.map((word) => word.selection)).not.toContain('anfangen')
  })

  it('filters cached levels below the minimum and skips unknown levels', () => {
    const levels = new Map<string, 'A2' | 'B2' | null>([
      ['fange', 'A2'],
      ['Bank', 'B2'],
      ['Holz', null],
    ])
    const planned = planPrefetchWords({
      cues: CUES,
      time: 0,
      lookaheadMinutes: 1,
      minLevel: 'B1',
      levelOf: (selection) => levels.get(selection),
    })
    expect(planned.map((word) => word.selection)).toContain('Bank')
    expect(planned.map((word) => word.selection)).not.toContain('fange')
    expect(planned.map((word) => word.selection)).not.toContain('Holz')
    // Never seen: still worth asking once.
    expect(planned.map((word) => word.selection)).toContain('Morgen')
  })

  it('dedupes the same selection and sentence and honours include/maxWords', () => {
    const cues: CaptionCue[] = [
      { start: 0, end: 4, text: 'Bank Bank Haus' },
      { start: 5, end: 9, text: 'Baum' },
    ]
    const planned = planPrefetchWords({
      cues,
      time: 0,
      lookaheadMinutes: 1,
      minLevel: 'A1',
      levelOf: () => undefined,
      maxWords: 2,
      include: (candidate) => candidate.selection !== 'Haus',
    })
    expect(planned).toHaveLength(2)
    expect(planned.map((word) => word.selection)).toEqual(['Bank', 'Baum'])
    const keys = planned.map((word) => word.key)
    expect(new Set(keys).size).toBe(keys.length)
  })
})
