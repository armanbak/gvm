import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { AiGrammarResponse } from '@wortschatz/shared'
import { GrammarResult } from './GrammarResult'

const GRAMMAR: AiGrammarResponse = {
  title: 'Passiv im Präsens',
  level: 'B1',
  explanationSimple: 'Die Handlung ist wichtig, nicht die Person.',
  formation: ['werden + Partizip II'],
  usage: ['Man nennt die Person nicht.'],
  examples: [
    { de: 'Das Brot wird gebacken.', note: null },
    { de: 'Die Mails werden gelesen.', note: null },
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
    {
      kind: 'single-choice',
      question: 'Welcher Satz ist Passiv?',
      options: ['Er verkauft das Haus.', 'Das Haus wird verkauft.'],
      answer: 'Das Haus wird verkauft.',
      answerIndex: 1,
      explanation: 'Passiv ist werden + Partizip II.',
    },
  ],
}

function renderResult(props: Partial<Parameters<typeof GrammarResult>[0]> = {}) {
  render(
    <GrammarResult
      grammar={GRAMMAR}
      invalid={[]}
      topic="Passiv im Präsens"
      saving={false}
      saved={false}
      onSave={() => {}}
      onReset={() => {}}
      {...props}
    />,
  )
}

describe('GrammarResult', () => {
  it('marks text sections selectable for the toolbar, but not the quiz', () => {
    renderResult({})
    for (const label of ['Erklärung', 'Bildung', 'Verwendung', 'Beispiele', 'Nicht verwechseln', 'Achtung']) {
      expect(screen.getByLabelText(label, { selector: 'section' })).toHaveAttribute(
        'data-selectable',
      )
    }
    expect(screen.getByLabelText('Test dich', { selector: 'section' })).not.toHaveAttribute(
      'data-selectable',
    )
  })

  it('calls onSave and onReset', () => {
    const onSave = vi.fn()
    const onReset = vi.fn()
    renderResult({ onSave, onReset })
    screen.getByRole('button', { name: 'Erklärung speichern' }).click()
    expect(onSave).toHaveBeenCalledTimes(1)
    screen.getByRole('button', { name: 'Andere Grammatik fragen' }).click()
    expect(onReset).toHaveBeenCalledTimes(1)
  })
})
