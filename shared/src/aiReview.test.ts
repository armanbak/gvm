import { describe, expect, it } from 'vitest'
import { aiRequestSchema, geminiSchemaFrom } from './ai'
import { aiReviewResponseSchema, salvageReview } from './aiReview'

/** Every node of the JSON Schema handed to Gemini's `responseSchema`. */
function visit(node: unknown, onNode: (record: Record<string, unknown>) => void): void {
  if (Array.isArray(node)) {
    node.forEach((entry) => visit(entry, onNode))
    return
  }
  if (node === null || typeof node !== 'object') return
  const record = node as Record<string, unknown>
  onNode(record)
  Object.values(record).forEach((value) => visit(value, onNode))
}

const REVIEW = {
  correctedText: 'Ich habe gestern einen schönen Film gesehen.',
  summary: 'Gute Wortwahl, aber ein Grammatikfehler beim Artikel.',
  grade: { score: 78, examGrade: 3, cefr: 'B1', verdict: 'Solide B1-Leistung.' },
  sections: [{ kind: 'grammar', comment: 'Die Artikel brauchen noch Übung.', cefr: 'B1' }],
  issues: [
    {
      category: 'grammar',
      original: 'ein schönen Film',
      suggestion: 'einen schönen Film',
      explanation: 'Nach dem unbestimmten Artikel im Akkusativ steht -en.',
      severity: 'medium',
    },
  ],
}

describe('geminiReviewResponseSchema', () => {
  it('emits no anyOf and no null type (Gemini answers 400 INVALID_ARGUMENT)', () => {
    const schema = geminiSchemaFrom(aiReviewResponseSchema)
    visit(schema, (record) => {
      expect(record).not.toHaveProperty('anyOf')
      expect(record).not.toHaveProperty('$ref')
      expect(record).not.toHaveProperty('$defs')
      expect(record).not.toHaveProperty('additionalProperties')
      expect(record).not.toHaveProperty('default')
      expect(record).not.toHaveProperty('minItems')
      expect(record).not.toHaveProperty('maxItems')
      if (typeof record['type'] === 'string') expect(record['type']).not.toBe('null')
      if (Array.isArray(record['type'])) {
        expect(record['type'] as string[]).not.toContain('null')
      }
    })
  })

  it('still describes the same answer the worker validates', () => {
    const schema = geminiSchemaFrom(aiReviewResponseSchema)
    expect(schema).toMatchObject({ type: 'object' })
    expect(aiReviewResponseSchema.safeParse(REVIEW).success).toBe(true)
  })
})

describe('salvageReview', () => {
  it('keeps valid findings and reports the rejected positions', () => {
    const salvaged = salvageReview({
      ...REVIEW,
      issues: [...REVIEW.issues, { category: 'grammar', original: '', suggestion: 'x' }],
    })
    expect(salvaged?.review.issues).toHaveLength(1)
    expect(salvaged?.invalid).toHaveLength(1)
    expect(salvaged?.invalid[0]).toMatchObject({ index: 1, category: 'grammar' })
  })

  it('caps salvaged sections at the response schema limit', () => {
    // A larger answer must not salvage into something the schema rejects.
    const sections = Array.from({ length: 12 }, (_, i) => ({
      kind: 'grammar',
      comment: `Punkt ${i}`,
      cefr: 'B1',
    }))
    const salvaged = salvageReview({ ...REVIEW, sections })
    expect(salvaged?.review.sections).toHaveLength(8)
    expect(aiReviewResponseSchema.safeParse(salvaged!.review).success).toBe(true)
  })

  it('returns null when the grade or the texts are unusable', () => {
    expect(salvageReview({ ...REVIEW, grade: { score: 500 } })).toBeNull()
    expect(salvageReview({ ...REVIEW, correctedText: '  ' })).toBeNull()
    expect(salvageReview({ words: [] })).toBeNull()
    expect(salvageReview(null)).toBeNull()
  })

  it('accepts a perfect review with no findings', () => {
    const perfect = { ...REVIEW, issues: [], sections: [] }
    expect(aiReviewResponseSchema.safeParse(perfect).success).toBe(true)
    expect(salvageReview(perfect)?.review.issues).toEqual([])
  })
})

describe('review_text request', () => {
  it('needs a text or a photo, not both', () => {
    expect(
      aiRequestSchema.safeParse({ task: 'review_text', text: 'Hallo Welt', targetLevel: 'B1' })
        .success,
    ).toBe(true)
    expect(
      aiRequestSchema.safeParse({
        task: 'review_text',
        image: { mimeType: 'image/jpeg', data: 'aGVsbG8=' },
        targetLevel: 'A2',
      }).success,
    ).toBe(true)
    expect(aiRequestSchema.safeParse({ task: 'review_text' }).success).toBe(false)
    expect(aiRequestSchema.safeParse({ task: 'review_text', text: '   ' }).success).toBe(false)
  })
})
