/**
 * Pure helpers for the grammar tutor tab. No React here so the logic is
 * unit testable under the node-based unit config.
 */
import { MAX_GRAMMAR_TOPIC_CHARS, type AiGrammarQuiz } from '@wortschatz/shared'

/** Trims a hurried topic ("  Passiv im Präsens  " -> "Passiv im Präsens"). */
export function cleanGrammarTopic(value: string): string {
  return value.trim().replace(/\s+/g, ' ').slice(0, MAX_GRAMMAR_TOPIC_CHARS)
}

/** Case- and whitespace-tolerant comparison for gap-fill answers. */
export function normalizeAnswer(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('de')
}

export function isGapFillCorrect(question: AiGrammarQuiz, given: string): boolean {
  return normalizeAnswer(given) === normalizeAnswer(question.answer)
}

export function isChoiceCorrect(question: AiGrammarQuiz, chosenIndex: number): boolean {
  if (question.kind !== 'single-choice') return false
  return question.answerIndex === chosenIndex
}
