import { describe, expect, it } from 'vitest'
import { aiRequestSchema } from './ai'
import { fullPrompt } from './prompt'

const tinyImage = { mimeType: 'image/jpeg', data: 'abc' }

describe('new AI tasks', () => {
  it('requires a photo for extraction and accepts marking choices', () => {
    expect(aiRequestSchema.safeParse({ task: 'extract_words' }).success).toBe(false)
    const parsed = aiRequestSchema.safeParse({
      task: 'extract_words',
      image: tinyImage,
      marking: 'highlight',
      markingColor: 'green',
    })
    expect(parsed.success).toBe(true)
  })

  it('requires a level for reading, writing and speaking prompts', () => {
    expect(aiRequestSchema.safeParse({ task: 'reading_text' }).success).toBe(false)
    expect(aiRequestSchema.safeParse({ task: 'writing_prompt' }).success).toBe(false)
    expect(aiRequestSchema.safeParse({ task: 'speaking_prompt' }).success).toBe(false)
    expect(
      aiRequestSchema.safeParse({ task: 'reading_text', examLevel: 'B1' }).success,
    ).toBe(true)
    expect(
      aiRequestSchema.safeParse({ task: 'writing_prompt', examLevel: 'B1' }).success,
    ).toBe(true)
    expect(
      aiRequestSchema.safeParse({ task: 'speaking_prompt', examLevel: 'B1' }).success,
    ).toBe(true)
  })

  it('accepts every CEFR level for reading practice, not just exam levels', () => {
    expect(
      aiRequestSchema.safeParse({ task: 'reading_text', readingLevel: 'A1' }).success,
    ).toBe(true)
    expect(
      aiRequestSchema.safeParse({ task: 'reading_text', readingLevel: 'C2' }).success,
    ).toBe(true)
    expect(aiRequestSchema.safeParse({ task: 'reading_text', readingLevel: 'Z9' }).success).toBe(
      false,
    )
  })

  it('puts the marking and level into the prompt text', () => {
    const extract = fullPrompt('extract_words', { marking: 'highlight', markingColor: 'blue' })
    expect(extract).toContain('highlighted in blue')
    const reading = fullPrompt('reading_text', { level: 'A2', theme: 'Reisen' })
    expect(reading).toContain('CEFR level A2')
    expect(reading).toContain('Reisen')
    const writing = fullPrompt('writing_prompt', { level: 'B2' })
    expect(writing).toContain('CEFR level B2')
    const speaking = fullPrompt('speaking_prompt', { level: 'A2', theme: 'Reisen' })
    expect(speaking).toContain('CEFR level A2')
    expect(speaking).toContain('Reisen')
    expect(speaking).toContain('Sprechen')
  })
})
