import { describe, expect, it } from 'vitest'
import type { AiGrammarQuiz } from '@wortschatz/shared'
import {
  cleanGrammarTopic,
  isChoiceCorrect,
  isGapFillCorrect,
  normalizeAnswer,
} from './grammarUtils'

describe('cleanGrammarTopic', () => {
  it('trims and collapses whitespace', () => {
    expect(cleanGrammarTopic('  Passiv   im Präsens  ')).toBe('Passiv im Präsens')
  })

  it('caps at the topic limit', () => {
    expect(cleanGrammarTopic('x'.repeat(500)).length).toBeLessThanOrEqual(120)
  })
})

describe('quiz grading', () => {
  it('compares gap-fills case- and whitespace-insensitively', () => {
    const question: AiGrammarQuiz = {
      kind: 'gap-fill',
      question: 'Die Briefe ___ gebracht.',
      options: [],
      answer: 'werden',
      answerIndex: null,
      explanation: 'Plural braucht werden.',
    }
    expect(normalizeAnswer('  Werden ')).toBe('werden')
    expect(isGapFillCorrect(question, 'WERDEN')).toBe(true)
    expect(isGapFillCorrect(question, 'wird')).toBe(false)
  })

  it('grades single-choice by index', () => {
    const question: AiGrammarQuiz = {
      kind: 'single-choice',
      question: 'Welcher Satz ist Passiv?',
      options: ['a', 'b'],
      answer: 'b',
      answerIndex: 1,
      explanation: 'werden + Partizip II.',
    }
    expect(isChoiceCorrect(question, 1)).toBe(true)
    expect(isChoiceCorrect(question, 0)).toBe(false)
  })
})
