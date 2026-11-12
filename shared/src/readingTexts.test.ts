import { describe, expect, it } from 'vitest'
import { saveReadingTextInputSchema } from './readingTexts'

const READING = {
  title: 'Ein Tag am See',
  level: 'B1',
  text: 'Am Morgen fuhren wir mit dem Fahrrad an den See. Das Wasser war still und der Himmel klar.',
  questions: [
    { question: 'Womit fuhren sie?', options: ['Auto', 'Fahrrad', 'Zug', 'Bus'], answerIndex: 1 },
    {
      question: 'Wie war das Wasser?',
      options: ['still', 'warm', 'dreckig', 'tief'],
      answerIndex: 0,
    },
    { question: 'Wohin fuhren sie?', options: ['Berg', 'See', 'Stadt', 'Wald'], answerIndex: 1 },
  ],
}

describe('saveReadingTextInputSchema', () => {
  it('defaults the topic when a text is saved without one', () => {
    const parsed = saveReadingTextInputSchema.parse({ reading: READING })
    expect(parsed.topic).toBe('')
    expect(parsed.reading.title).toBe('Ein Tag am See')
  })

  it('rejects an invalid reading answer', () => {
    expect(
      saveReadingTextInputSchema.safeParse({
        reading: { ...READING, questions: READING.questions.slice(0, 1) },
      }).success,
    ).toBe(false)
  })
})
