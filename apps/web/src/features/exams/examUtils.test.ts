import { describe, expect, it } from 'vitest'
import { isExamAnswerCorrect, normalizeExamAnswer } from './examUtils'

describe('normalizeExamAnswer', () => {
  it('ignores case, punctuation and repeated spaces', () => {
    expect(normalizeExamAnswer('  Die  Bewerbung, bitte! ')).toBe('die bewerbung bitte')
  })
})

describe('isExamAnswerCorrect', () => {
  it('accepts a clean typed answer', () => {
    expect(isExamAnswerCorrect('sich bewerben', 'Sich bewerben.')).toBe(true)
  })

  it('rejects a different answer and an empty expectation', () => {
    expect(isExamAnswerCorrect('sich bewerben', 'bewerben')).toBe(false)
    expect(isExamAnswerCorrect('', '')).toBe(false)
  })
})
