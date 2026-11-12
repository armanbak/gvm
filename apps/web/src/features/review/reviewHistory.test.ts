import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiReviewResponse } from '@wortschatz/shared'
import {
  addReviewHistory,
  clearReviewHistory,
  loadReviewHistory,
  removeReviewHistory,
  scoreLabel,
} from './reviewHistory'

function memoryStorage(): Storage {
  const values = new Map<string, string>()
  return {
    get length() {
      return values.size
    },
    clear: () => values.clear(),
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => {
      values.delete(key)
    },
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
  }
}

const review: AiReviewResponse = {
  correctedText: 'Ich habe einen Film gesehen.',
  summary: 'Gut.',
  grade: { score: 82, examGrade: 2, cefr: 'B1', verdict: 'Solide.' },
  sections: [],
  issues: [],
}

describe('review history', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { localStorage: memoryStorage() })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps the newest entry first and removes by id', () => {
    clearReviewHistory()
    const afterFirst = addReviewHistory({
      level: 'B1',
      topic: 'Arbeit',
      text: 'Text',
      score: 82,
      examGrade: 2,
      review,
      invalid: [],
    })
    expect(afterFirst).toHaveLength(1)
    const afterSecond = addReviewHistory({
      level: 'A2',
      topic: null,
      text: null,
      score: 55,
      examGrade: 4,
      review,
      invalid: [],
    })
    expect(afterSecond.map((entry) => entry.level)).toEqual(['A2', 'B1'])
    expect(loadReviewHistory()).toHaveLength(2)
    const id = afterSecond[0]!.id
    expect(removeReviewHistory(id).map((entry) => entry.level)).toEqual(['B1'])
  })

  it('survives a broken stored value', () => {
    window.localStorage.setItem('wortschatz.review.history', '{not json')
    expect(loadReviewHistory()).toEqual([])
  })

  it('labels scores for the history row', () => {
    expect(scoreLabel(90)).toBe('Sehr gut')
    expect(scoreLabel(30)).toBe('Nicht bestanden')
  })
})
