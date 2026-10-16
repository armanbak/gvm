import { describe, expect, it } from 'vitest'
import { aiRequestSchema } from './ai'
import { aiGrammarResponseSchema, salvageGrammar } from './aiGrammar'
import { systemPromptFor, taskBlock } from './prompt'

function validGrammar(): Record<string, unknown> {
  const quiz = (kind: string, index: number) =>
    kind === 'single-choice'
      ? {
          kind,
          question: `Frage ${index}`,
          options: ['a', 'b', 'c', 'd'],
          answer: 'b',
          answerIndex: 1,
          explanation: 'Weil es so ist.',
        }
      : {
          kind,
          question: `Lücke ___ ${index}`,
          options: [],
          answer: 'wird',
          answerIndex: null,
          explanation: 'Weil es so ist.',
        }
  return {
    title: 'Passiv im Präsens',
    level: 'B1',
    explanationSimple: 'Die Handlung ist wichtig, nicht die Person.',
    formation: ['werden + Partizip II'],
    usage: ['Man nennt die Person nicht.'],
    examples: [
      { de: 'Das Brot wird gebacken.', note: null },
      { de: 'Die Mails werden gelesen.', note: null },
      { de: 'Das Haus wird verkauft.', note: null },
      { de: 'Die Tür wird geöffnet.', note: null },
    ],
    compare: [
      {
        topic: 'Zustandspassiv',
        difference: 'Ergebnis statt Handlung.',
        exampleDe: 'Die Tür wird geschlossen.',
        exampleContrastDe: 'Die Tür ist geschlossen.',
      },
    ],
    pitfalls: ['Nicht mit Perfekt mischen.'],
    quiz: [
      quiz('single-choice', 1),
      quiz('single-choice', 2),
      quiz('single-choice', 3),
      quiz('gap-fill', 4),
      quiz('gap-fill', 5),
    ],
  }
}

describe('salvageGrammar', () => {
  it('accepts a full tutor answer', () => {
    const salvaged = salvageGrammar(validGrammar())
    expect(salvaged).not.toBeNull()
    expect(salvaged!.grammar.title).toBe('Passiv im Präsens')
    expect(salvaged!.grammar.quiz).toHaveLength(5)
    expect(salvaged!.invalid).toEqual([])
  })

  it('drops a broken quiz question instead of failing the answer', () => {
    const raw = validGrammar()
    ;(raw.quiz as unknown[]).push({ kind: 'single-choice', question: '', options: [] })
    const salvaged = salvageGrammar(raw)
    expect(salvaged).not.toBeNull()
    expect(salvaged!.grammar.quiz).toHaveLength(5)
    expect(salvaged!.invalid).toHaveLength(1)
  })

  it('caps salvaged examples at the response schema limit', () => {
    // A bigger answer must not salvage into something the save route rejects.
    const raw = validGrammar()
    ;(raw.examples as unknown[]).push(
      ...Array.from({ length: 8 }, (_, i) => ({ de: `Extra ${i}`, note: null })),
    )
    const salvaged = salvageGrammar(raw)
    expect(salvaged).not.toBeNull()
    expect(salvaged!.grammar.examples).toHaveLength(10)
    expect(aiGrammarResponseSchema.safeParse(salvaged!.grammar).success).toBe(true)
  })

  it('rejects answers without a title, explanation or enough examples', () => {
    expect(salvageGrammar({ ...validGrammar(), title: '  ' })).toBeNull()
    expect(salvageGrammar({ ...validGrammar(), explanationSimple: '' })).toBeNull()
    expect(
      salvageGrammar({ ...validGrammar(), examples: [{ de: 'Nur eins.' }] }),
    ).toBeNull()
    expect(salvageGrammar({ nope: true })).toBeNull()
  })

  it('normalises a lowercase level', () => {
    const salvaged = salvageGrammar({ ...validGrammar(), level: 'b1' })
    expect(salvaged?.grammar.level).toBe('B1')
  })
})

describe('explain_grammar request wiring', () => {
  it('requires a grammar topic', () => {
    expect(
      aiRequestSchema.safeParse({ task: 'explain_grammar', grammar: '  ' }).success,
    ).toBe(false)
    expect(aiRequestSchema.safeParse({ task: 'explain_grammar', grammar: 'Passiv' }).success).toBe(
      true,
    )
  })

  it('builds a tutor task block with a Goethe-flavoured system prompt', () => {
    expect(systemPromptFor('explain_grammar')).toContain('Goethe')
    expect(systemPromptFor('explain_grammar')).toContain('Judge the topic')
    const block = taskBlock('explain_grammar', {
      grammar: 'Konjunktiv II',
    })
    expect(block).toContain('Konjunktiv II')
    expect(block).toContain('Judge its CEFR difficulty yourself')
    expect(block).not.toContain('target level')
  })
})
