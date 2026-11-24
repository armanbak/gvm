import { describe, expect, it } from 'vitest'
import { planReadingWords } from './readingPrefetch'

const TEXT =
  'Am Morgen gingen wir zum See. Ich gebe nicht auf. Das Wasser war still und der Himmel klar.'

describe('planReadingWords', () => {
  it('walks only the configured window and keeps the sentence', () => {
    const plan = planReadingWords({
      text: TEXT,
      from: 0,
      aheadWords: 4,
      minLevel: 'A1',
      levelOf: () => 'B1',
    })
    expect(plan.map((item) => item.selection)).toEqual(['Am', 'Morgen', 'gingen', 'wir'])
    expect(plan[0]?.sentence).toBe('Am Morgen gingen wir zum See.')
  })

  it('starts at the reading frontier', () => {
    const plan = planReadingWords({
      text: TEXT,
      from: 6,
      aheadWords: 4,
      minLevel: 'A1',
      levelOf: () => 'B1',
    })
    expect(plan[0]?.selection).toBe('Ich')
  })

  it('keeps the separated verb stem and carries its sentence', () => {
    const plan = planReadingWords({
      text: TEXT,
      from: 6,
      aheadWords: 10,
      minLevel: 'A1',
      levelOf: () => 'B1',
    })
    expect(plan.find((item) => item.selection === 'gebe')).toMatchObject({
      surface: 'gebe',
      sentence: 'Ich gebe nicht auf.',
    })
    expect(plan.map((item) => item.selection)).not.toContain('aufgeben')
  })

  it('skips below-level words and never retries unknown ones', () => {
    const plan = planReadingWords({
      text: TEXT,
      from: 0,
      aheadWords: 20,
      minLevel: 'B1',
      levelOf: (word) => (word === 'Morgen' ? 'A2' : word === 'See' ? null : 'B1'),
    })
    expect(plan.map((item) => item.selection)).not.toContain('Morgen')
    expect(plan.map((item) => item.selection)).not.toContain('See')
    expect(plan.map((item) => item.selection)).toContain('Wasser')
  })

  it('deduplicates the same word in the same sentence', () => {
    const plan = planReadingWords({
      text: 'der Mann und der Mann',
      from: 0,
      aheadWords: 10,
      minLevel: 'A1',
      levelOf: () => 'B1',
    })
    expect(plan.filter((item) => item.selection === 'der')).toHaveLength(1)
  })
})
