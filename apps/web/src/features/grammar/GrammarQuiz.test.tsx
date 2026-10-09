import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { AiGrammarQuiz } from '@wortschatz/shared'
import { GrammarQuiz } from './GrammarQuiz'

const QUIZ: AiGrammarQuiz[] = [
  {
    kind: 'single-choice',
    question: 'Welcher Satz ist Passiv?',
    options: ['Er verkauft das Haus.', 'Das Haus wird verkauft.'],
    answer: 'Das Haus wird verkauft.',
    answerIndex: 1,
    explanation: 'Passiv ist werden + Partizip II.',
  },
  {
    kind: 'gap-fill',
    question: 'Die Briefe ___ jeden Tag gebracht.',
    options: [],
    answer: 'werden',
    answerIndex: null,
    explanation: 'Plural braucht werden.',
  },
]

describe('GrammarQuiz', () => {
  it('checks answers and shows the score with a retry', () => {
    render(<GrammarQuiz quiz={QUIZ} />)

    fireEvent.click(screen.getByRole('radio', { name: 'Das Haus wird verkauft.' }))
    fireEvent.click(screen.getAllByText('Prüfen')[0]!)
    expect(screen.getByText('Richtig!')).toBeInTheDocument()
    expect(screen.getByText('Passiv ist werden + Partizip II.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Deine Antwort'), { target: { value: 'wird' } })
    fireEvent.click(screen.getByText('Prüfen'))
    expect(screen.getByText('Richtig wäre:')).toBeInTheDocument()
    expect(screen.getByText('1 von 2 richtig — gut gemacht!')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Nochmal üben'))
    expect(screen.queryByText('Richtig!')).not.toBeInTheDocument()
  })

  it('renders nothing without questions', () => {
    const { container } = render(<GrammarQuiz quiz={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
