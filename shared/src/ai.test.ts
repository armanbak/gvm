import { describe, expect, it } from 'vitest'
import { aiResponseSchema, findMissingWords, geminiResponseSchema, normalizeGermanLemma } from './ai'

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

describe('geminiResponseSchema', () => {
  it('emits no anyOf and no null type (Gemini answers 400 INVALID_ARGUMENT)', () => {
    const schema = geminiResponseSchema()
    visit(schema, (record) => {
      expect(record).not.toHaveProperty('anyOf')
      expect(record).not.toHaveProperty('$ref')
      expect(record).not.toHaveProperty('$defs')
      expect(record).not.toHaveProperty('additionalProperties')
      expect(record).not.toHaveProperty('default')
      // Nested array counts (words → meanings → examples) are rejected too.
      expect(record).not.toHaveProperty('minItems')
      expect(record).not.toHaveProperty('maxItems')
      if (typeof record['type'] === 'string') expect(record['type']).not.toBe('null')
      if (Array.isArray(record['type'])) {
        expect(record['type'] as string[]).not.toContain('null')
      }
    })
  })

  it('marks every nullable field with nullable: true instead', () => {
    const schema = geminiResponseSchema() as {
      properties: { words: { items: { properties: Record<string, unknown> } } }
    }
    const word = schema.properties.words.items.properties
    expect(word['cefrLevel']).toMatchObject({ type: 'string', nullable: true })
    const details = (word['details'] as { properties: Record<string, unknown> }).properties
    expect(details['article']).toMatchObject({
      type: 'string',
      enum: ['der', 'die', 'das'],
      nullable: true,
    })
    expect(details['plural']).toMatchObject({ type: 'string', nullable: true })
  })

  it('still describes the same answer the worker validates', () => {
    const schema = geminiResponseSchema()
    expect(schema).toMatchObject({ type: 'object', required: ['words'] })
    // The schema is a convenience; the Zod parse is the guarantee.
    expect(aiResponseSchema.safeParse({ words: [] }).success).toBe(true)
  })
})

describe('findMissingWords', () => {
  it('matches case-insensitively with collapsed whitespace', () => {
    expect(findMissingWords(['Bahnhof'], ['bahnhof'])).toEqual([])
    expect(findMissingWords(['sich  beeilen'], ['Sich beeilen'])).toEqual([])
  })

  it('ignores a leading article and surrounding quotes', () => {
    expect(normalizeGermanLemma('"Der Bahnhof"')).toBe('bahnhof')
    expect(findMissingWords(['Bahnhof'], ['der Bahnhof'])).toEqual([])
  })

  it('tolerates sich both ways', () => {
    expect(findMissingWords(['sich beeilen'], ['beeilen'])).toEqual([])
    expect(findMissingWords(['beeilen'], ['sich beeilen'])).toEqual([])
  })

  it('treats a full-size renamed answer as delivered, not missed', () => {
    // Infinitive conversion / spelling correction: 10 back for 10 asked.
    expect(findMissingWords(['geht', 'Haus'], ['gehen', 'Haus'])).toEqual([])
  })

  it('reports a true shortfall explicitly', () => {
    expect(findMissingWords(['Haus', 'Baum', 'Tisch'], ['Haus'])).toEqual(['Baum', 'Tisch'])
  })

  it('is count-aware for duplicate requests', () => {
    expect(findMissingWords(['Haus', 'Haus'], ['Haus'])).toEqual(['Haus'])
    expect(findMissingWords(['Haus', 'Haus'], ['Haus', 'Haus'])).toEqual([])
  })
})
