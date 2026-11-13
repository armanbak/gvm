import { describe, expect, it } from 'vitest'
import { aiRequestSchema, geminiSchemaFrom } from './ai'
import {
  MAX_SPEECH_ISSUES,
  MAX_SPEECH_SECTIONS,
  aiSpeechResponseSchema,
  salvageSpeech,
} from './aiSpeech'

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

const SPEECH = {
  transcript:
    'Also ich möchte über mein Lieblingshobby sprechen, das ist das Kochen. Ich koche gern weil es entspannt mich nach der Arbeit.',
  summary: 'Gute Aufgabenbewältigung, aber der Wortschatz bleibt knapp.',
  grade: { score: 72, examGrade: 3, cefr: 'B1', verdict: 'Solide B1-Leistung.' },
  sections: [
    { kind: 'task', comment: 'Das Thema ist vollständig behandelt.', cefr: 'B1' },
    { kind: 'pronunciation', comment: 'Die Endungen sind oft zu kurz.', cefr: 'B1' },
  ],
  issues: [
    {
      category: 'grammar',
      heard: 'weil es entspannt mich',
      suggestion: 'weil es mich entspannt',
      explanation: 'In einem Nebensatz mit weil steht das konjugierte Verb am Ende.',
      severity: 'medium',
    },
    {
      category: 'pronunciation',
      heard: 'Kochen',
      suggestion: 'Kochen [ˈkɔxn̩]',
      explanation: 'Das -en am Wortende wird sehr kurz gesprochen.',
      severity: 'minor',
    },
  ],
  followUps: ['Warum ist Kochen für dich entspannend?', 'Mit wem kochst du am liebsten?'],
}

describe('geminiSpeechResponseSchema', () => {
  it('emits no anyOf and no null type (Gemini answers 400 INVALID_ARGUMENT)', () => {
    const schema = geminiSchemaFrom(aiSpeechResponseSchema)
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
    const schema = geminiSchemaFrom(aiSpeechResponseSchema)
    expect(schema).toMatchObject({ type: 'object' })
    expect(aiSpeechResponseSchema.safeParse(SPEECH).success).toBe(true)
  })
})

describe('salvageSpeech', () => {
  it('keeps valid findings and reports the rejected positions', () => {
    const salvaged = salvageSpeech({
      ...SPEECH,
      issues: [...SPEECH.issues, { category: 'grammar', heard: '', suggestion: 'x' }],
    })
    expect(salvaged?.speech.issues).toHaveLength(2)
    expect(salvaged?.invalid).toHaveLength(1)
    expect(salvaged?.invalid[0]).toMatchObject({ index: 2, category: 'grammar' })
  })

  it('caps salvaged sections and findings at the response schema limits', () => {
    // A larger answer must not salvage into something the schema rejects.
    const sections = Array.from({ length: 12 }, (_, i) => ({
      kind: 'task',
      comment: `Punkt ${i}`,
      cefr: 'B1',
    }))
    const issues = Array.from({ length: 60 }, (_, i) => ({
      ...SPEECH.issues[0],
      heard: `Fehler ${i}`,
    }))
    const salvaged = salvageSpeech({ ...SPEECH, sections, issues })
    expect(salvaged?.speech.sections).toHaveLength(MAX_SPEECH_SECTIONS)
    expect(salvaged?.speech.issues).toHaveLength(MAX_SPEECH_ISSUES)
    expect(aiSpeechResponseSchema.safeParse(salvaged!.speech).success).toBe(true)
  })

  it('drops malformed follow-up strings instead of failing the whole answer', () => {
    const salvaged = salvageSpeech({
      ...SPEECH,
      followUps: ['Gute Frage?', 42, '   ', 'Noch eine Frage?'],
    })
    expect(salvaged?.speech.followUps).toEqual(['Gute Frage?', 'Noch eine Frage?'])
  })

  it('returns null when the transcript, summary or grade are unusable', () => {
    expect(salvageSpeech({ ...SPEECH, grade: { score: 500 } })).toBeNull()
    expect(salvageSpeech({ ...SPEECH, transcript: '  ' })).toBeNull()
    expect(salvageSpeech({ ...SPEECH, summary: '  ' })).toBeNull()
    expect(salvageSpeech({ words: [] })).toBeNull()
    expect(salvageSpeech(null)).toBeNull()
  })

  it('accepts a perfect read-aloud with no findings or follow-ups', () => {
    const perfect = { ...SPEECH, issues: [], sections: [], followUps: [] }
    expect(aiSpeechResponseSchema.safeParse(perfect).success).toBe(true)
    expect(salvageSpeech(perfect)?.speech.issues).toEqual([])
  })
})

describe('speak_review request', () => {
  const audio = { mimeType: 'audio/webm', data: 'aGVsbG8=' }

  it('needs a recording', () => {
    expect(aiRequestSchema.safeParse({ task: 'speak_review' }).success).toBe(false)
    expect(
      aiRequestSchema.safeParse({ task: 'speak_review', audio, speechMode: 'presentation' })
        .success,
    ).toBe(true)
  })

  it('needs the target sentence in pronunciation mode only', () => {
    expect(
      aiRequestSchema.safeParse({ task: 'speak_review', audio, speechMode: 'pronunciation' })
        .success,
    ).toBe(false)
    expect(
      aiRequestSchema.safeParse({
        task: 'speak_review',
        audio,
        speechMode: 'pronunciation',
        speechTarget: 'Am Wochenende probiere ich neue Rezepte aus.',
      }).success,
    ).toBe(true)
    expect(
      aiRequestSchema.safeParse({
        task: 'speak_review',
        audio,
        speechMode: 'presentation',
        speechTarget: '   ',
      }).success,
    ).toBe(true)
  })

  it('rejects audio formats Gemini cannot read and oversized recordings', () => {
    expect(
      aiRequestSchema.safeParse({
        task: 'speak_review',
        audio: { mimeType: 'audio/flac', data: 'aGVsbG8=' },
      }).success,
    ).toBe(false)
    expect(
      aiRequestSchema.safeParse({
        task: 'speak_review',
        audio: { mimeType: 'audio/webm', data: 'x'.repeat(2_000_001) },
      }).success,
    ).toBe(false)
    expect(
      aiRequestSchema.safeParse({
        task: 'speak_review',
        audio: { ...audio, durationSeconds: 301 },
      }).success,
    ).toBe(false)
  })
})
