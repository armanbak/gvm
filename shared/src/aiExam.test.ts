import { describe, expect, it } from 'vitest'
import { aiRequestSchema } from './ai'
import {
  aiExamGuideSchema,
  salvageExamGuide,
  salvageExamPack,
} from './aiExam'
import { salvageTranslation, translationResponseSchema } from './aiReading'

const theme = {
  title: 'Arbeit',
  titleFa: 'کار',
  summaryDe: 'Bewerbung und Beruf.',
  summaryFa: 'درخواست کار و شغل.',
  whyItMatters: 'Kommt oft vor.',
  subtopics: ['Bewerbung'],
  typicalTasks: [{ module: 'lesen', task: 'Anzeige lesen', tip: null }],
  keyVocabulary: [{ de: 'die Stelle', fa: 'جایگاه' }],
  redemittel: [{ de: 'Ich bewerbe mich.', fa: 'درخواست می‌دهم.' }],
}

const guide = {
  title: 'Goethe B1',
  provider: 'goethe',
  level: 'B1',
  intro: 'Übung.',
  disclaimer: 'Keine offizielle Liste.',
  themes: [theme],
}

describe('exam schemas', () => {
  it('accepts a complete guide', () => {
    expect(aiExamGuideSchema.safeParse(guide).success).toBe(true)
  })

  it('keeps valid themes and reports the broken position', () => {
    const salvaged = salvageExamGuide({ ...guide, themes: [theme, { title: 'Kaputt' }] })
    expect(salvaged?.guide.themes).toHaveLength(1)
    expect(salvaged?.invalid).toHaveLength(1)
    expect(salvaged?.invalid[0]?.index).toBe(1)
  })

  it('rejects a guide without a provider', () => {
    expect(salvageExamGuide({ ...guide, provider: 'telc' })).toBeNull()
  })

  it('reports a single-choice question without a valid answer index', () => {
    const salvaged = salvageExamPack({
      provider: 'osd',
      level: 'B2',
      theme: 'Umwelt',
      intro: 'Übung.',
      questions: [
        {
          kind: 'single-choice',
          module: 'lesen',
          question: 'Was passt?',
          options: ['a', 'b'],
          answer: 'a',
          answerIndex: 5,
          explanation: 'Weil a passt.',
          modelAnswer: null,
          tip: null,
        },
      ],
    })
    expect(salvaged).toBeNull()
  })
})

describe('translation schema', () => {
  it('accepts a translation without a note', () => {
    expect(translationResponseSchema.parse({ translation: 'سلام' }).note).toBeNull()
  })

  it('salvages a non-empty translation from extra fields', () => {
    expect(salvageTranslation({ translation: '  حال من خوب است.  ', extra: 1 })).toEqual({
      translation: 'حال من خوب است.',
      note: null,
    })
  })

  it('rejects an empty translation', () => {
    expect(salvageTranslation({ translation: '   ' })).toBeNull()
  })
})

describe('exam and translation requests', () => {
  it('requires a provider and level for a guide', () => {
    expect(aiRequestSchema.safeParse({ task: 'exam_guide' }).success).toBe(false)
    expect(
      aiRequestSchema.safeParse({ task: 'exam_guide', examProvider: 'goethe', examLevel: 'B1' })
        .success,
    ).toBe(true)
  })

  it('requires a theme for questions', () => {
    expect(
      aiRequestSchema.safeParse({
        task: 'exam_questions',
        examProvider: 'osd',
        examLevel: 'B2',
      }).success,
    ).toBe(false)
    expect(
      aiRequestSchema.safeParse({
        task: 'exam_questions',
        examProvider: 'osd',
        examLevel: 'B2',
        examTheme: 'Umwelt',
      }).success,
    ).toBe(true)
  })

  it('requires a passage for translation', () => {
    expect(aiRequestSchema.safeParse({ task: 'translate_text' }).success).toBe(false)
    expect(aiRequestSchema.safeParse({ task: 'translate_text', text: 'Hallo' }).success).toBe(true)
  })
})
