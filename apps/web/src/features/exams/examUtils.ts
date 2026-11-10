/**
 * Pure helpers for the exam trainer. No React, so the answer checking is
 * unit testable beside the grammar helpers.
 */
import { EXAM_MODULE_LABELS, type ExamModule } from '@wortschatz/shared'

export function moduleLabel(module: ExamModule): string {
  return EXAM_MODULE_LABELS[module] ?? module
}

/** Case-, space- and punctuation-tolerant comparison for typed answers. */
export function normalizeExamAnswer(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase('de')
    .replace(/[.,!?;:„“"'’]/g, '')
    .replace(/\s+/g, ' ')
}

export function isExamAnswerCorrect(expected: string, given: string): boolean {
  const cleanExpected = normalizeExamAnswer(expected)
  return cleanExpected.length > 0 && cleanExpected === normalizeExamAnswer(given)
}
