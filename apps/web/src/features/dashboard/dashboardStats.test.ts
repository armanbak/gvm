import { describe, expect, it } from 'vitest'
import { nounWord } from '../../test/words'
import { computeDashboardStats } from './dashboardStats'

const CATEGORIES = [
  { id: 'c1', name: 'Travel', color: 'teal', sortOrder: 0 },
  { id: 'c2', name: 'Food', color: 'rose', sortOrder: 1 },
] as const

const SECTIONS = [
  { id: 's1', categoryId: 'c1', name: 'Station', sortOrder: 0 },
  { id: 's2', categoryId: 'c1', name: 'Airport', sortOrder: 1 },
  { id: 's3', categoryId: 'c2', name: 'Restaurant', sortOrder: 0 },
] as const

describe('computeDashboardStats', () => {
  it('reports zeros for an empty library', () => {
    const stats = computeDashboardStats([...CATEGORIES], [...SECTIONS], [])
    expect(stats.overall).toMatchObject({ total: 0, known: 0, learning: 0, pct: 0 })
    expect(stats.unfiled.total).toBe(0)
    expect(stats.categories).toHaveLength(2)
    expect(stats.categories[0]).toMatchObject({ total: 0, pct: 0 })
  })

  it('splits known and still-learning per category and section', () => {
    const words = [
      nounWord({ knownStatus: 'known', sectionIds: ['s1'] }, 'w1'),
      nounWord({ knownStatus: 'unknown', sectionIds: ['s1'] }, 'w2'),
      nounWord({ knownStatus: 'known', sectionIds: ['s3'] }, 'w3'),
    ]
    const stats = computeDashboardStats([...CATEGORIES], [...SECTIONS], words)

    expect(stats.overall).toMatchObject({ total: 3, known: 2, learning: 1, pct: 67 })

    const travel = stats.categories.find((c) => c.category.id === 'c1')!
    expect(travel).toMatchObject({ total: 2, known: 1, learning: 1, pct: 50 })
    expect(travel.sections.find((s) => s.section.id === 's1')).toMatchObject({
      total: 2,
      known: 1,
      pct: 50,
    })
    expect(travel.sections.find((s) => s.section.id === 's2')).toMatchObject({ total: 0, pct: 0 })

    const food = stats.categories.find((c) => c.category.id === 'c2')!
    expect(food).toMatchObject({ total: 1, known: 1, pct: 100 })
  })

  it('counts a multi-section word once overall and once per category', () => {
    const words = [nounWord({ knownStatus: 'known', sectionIds: ['s1', 's2'] }, 'w1')]
    const stats = computeDashboardStats([...CATEGORIES], [...SECTIONS], words)

    expect(stats.overall).toMatchObject({ total: 1, known: 1 })
    const travel = stats.categories.find((c) => c.category.id === 'c1')!
    // Both sections see the word, the category dedupes it back to one.
    expect(travel).toMatchObject({ total: 1, known: 1 })
    expect(travel.sections.find((s) => s.section.id === 's1')!.total).toBe(1)
    expect(travel.sections.find((s) => s.section.id === 's2')!.total).toBe(1)
  })

  it('collects words without a section as unfiled', () => {
    const words = [
      nounWord({ knownStatus: 'unknown', sectionIds: [] }, 'w1'),
      nounWord({ knownStatus: 'known', sectionIds: ['s1'] }, 'w2'),
    ]
    const stats = computeDashboardStats([...CATEGORIES], [...SECTIONS], words)

    expect(stats.overall.total).toBe(2)
    expect(stats.unfiled).toMatchObject({ total: 1, known: 0, learning: 1 })
    expect(stats.categories.find((c) => c.category.id === 'c1')).toMatchObject({ total: 1 })
  })

  it('dedupes repeated word ids', () => {
    const word = nounWord({ knownStatus: 'known', sectionIds: ['s1'] }, 'w1')
    const stats = computeDashboardStats([...CATEGORIES], [...SECTIONS], [word, word])
    expect(stats.overall).toMatchObject({ total: 1, known: 1 })
  })
})
