import { describe, expect, it } from 'vitest'
import { aiRequestSchema } from './ai'
import { INFINITIVE_RULE, SYSTEM_PROMPT, taskBlock } from './prompt'

describe('system prompt', () => {
  it('caps answers at ten words and forbids truncation', () => {
    expect(SYSTEM_PROMPT).toContain('at most 10 words')
    expect(SYSTEM_PROMPT).toContain('Never truncate the JSON')
  })
})

describe('translate_from_persian', () => {
  it('builds a task block carrying the Persian word', () => {
    const block = taskBlock('translate_from_persian', { persian: 'دوست داشتن' })
    expect(block).toContain('PERSIAN: دوست داشتن')
    expect(block).toContain('German translations')
  })

  it('requires a Persian word in the request schema', () => {
    expect(
      aiRequestSchema.safeParse({ task: 'translate_from_persian', persian: 'زیبا' }).success,
    ).toBe(true)
    const empty = aiRequestSchema.safeParse({ task: 'translate_from_persian', persian: '  ' })
    expect(empty.success).toBe(false)
    const missing = aiRequestSchema.safeParse({ task: 'translate_from_persian' })
    expect(missing.success).toBe(false)
  })
})

describe('verbsToInfinitive', () => {
  it('appends the infinitive rule when the setting is on', () => {
    const block = taskBlock('generate', { words: ['gegangen'], verbsToInfinitive: true })
    expect(block).toContain('WORDS: gegangen')
    expect(block).toContain(INFINITIVE_RULE)
    expect(block).toContain('infinitive')
  })

  it('leaves the prompt untouched when the setting is off or absent', () => {
    const plain = taskBlock('generate', { words: ['gegangen'] })
    expect(plain).not.toContain(INFINITIVE_RULE)
    const off = taskBlock('generate', { words: ['gegangen'], verbsToInfinitive: false })
    expect(off).not.toContain(INFINITIVE_RULE)
    expect(off).toBe(plain)
  })

  it('applies to single-word tasks too, not just lists', () => {
    const block = taskBlock('regenerate', {
      lemma: 'ging',
      type: 'verb',
      verbsToInfinitive: true,
    })
    expect(block).toContain('WORD: ging')
    expect(block).toContain(INFINITIVE_RULE)
  })
})
