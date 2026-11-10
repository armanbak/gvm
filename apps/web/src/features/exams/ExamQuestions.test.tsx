import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { AiExamPack } from '@wortschatz/shared'
import { ExamQuestions } from './ExamQuestions'

const PACK: AiExamPack = {
  provider: 'goethe',
  level: 'B1',
  theme: 'Arbeit und Beruf',
  intro: 'Übungsfragen.',
  questions: [
    {
      kind: 'single-choice',
      module: 'lesen',
      question: 'Was ist richtig?',
      options: ['die Bewerbung', 'der Bewerbung'],
      answer: 'die Bewerbung',
      answerIndex: 0,
      explanation: 'Die Bewerbung ist feminin.',
      modelAnswer: null,
      tip: 'Artikel mitlernen.',
    },
    {
      kind: 'gap-fill',
      module: 'schreiben',
      question: 'Ich ___ mich um die Stelle.',
      options: [],
      answer: 'bewerbe',
      answerIndex: null,
      explanation: 'Das Verb ist sich bewerben.',
      modelAnswer: null,
      tip: null,
    },
  ],
}

describe('ExamQuestions', () => {
  it('marks a correct choice and reveals the explanation', () => {
    render(<ExamQuestions pack={PACK} />)

    fireEvent.click(screen.getByText('die Bewerbung').closest('button')!)
    fireEvent.click(screen.getAllByText('Antwort zeigen')[0]!)
    expect(screen.getByText('Richtig')).toBeInTheDocument()
    expect(screen.getByText('Die Bewerbung ist feminin.')).toBeInTheDocument()
    expect(screen.getByText('Artikel mitlernen.')).toBeInTheDocument()
  })

  it('marks a wrong typed gap-fill answer but still shows the solution', () => {
    render(<ExamQuestions pack={PACK} />)

    fireEvent.change(screen.getByPlaceholderText('Antwort eintippen …'), {
      target: { value: 'bewerben' },
    })
    fireEvent.click(screen.getAllByText('Antwort zeigen')[1]!)
    expect(screen.getByText('Noch nicht richtig')).toBeInTheDocument()
    expect(screen.getByText('bewerbe')).toBeInTheDocument()
    expect(screen.getByText('Das Verb ist sich bewerben.')).toBeInTheDocument()
  })

  it('starts fresh when a different theme replaces the pack', () => {
    const { rerender } = render(<ExamQuestions pack={PACK} />)

    fireEvent.click(screen.getByText('die Bewerbung').closest('button')!)
    fireEvent.click(screen.getAllByText('Antwort zeigen')[0]!)
    expect(screen.getByText('Richtig')).toBeInTheDocument()

    rerender(
      <ExamQuestions
        pack={{
          ...PACK,
          theme: 'Wohnen',
          questions: [
            {
              kind: 'single-choice',
              module: 'lesen',
              question: 'Wo wohnst du?',
              options: ['in Berlin', 'nach Berlin'],
              answer: 'in Berlin',
              answerIndex: 0,
              explanation: 'Wohnen steht mit in.',
              modelAnswer: null,
              tip: null,
            },
          ],
        }}
      />,
    )

    expect(screen.queryByText('Richtig')).not.toBeInTheDocument()
    expect(screen.getByText('Wo wohnst du?')).toBeInTheDocument()
    expect(screen.getByText('Antwort zeigen')).toBeInTheDocument()
  })
})
