import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { aiWordSchemaFlexible, type AiWord } from '@wortschatz/shared'
import { AiResults } from './AiResults'

function word(contextMeaning: string | null): AiWord {
  return aiWordSchemaFlexible.parse({
    lemma: 'Bank',
    type: 'noun',
    details: { article: 'die', plural: 'Bänke' },
    meanings: [
      {
        isMain: true,
        persian: 'بانک',
        persianNote: null,
        germanExplanation: 'Ein Geldinstitut.',
        preposition: null,
        prepositionCase: null,
        similarWords: [],
        examples: [{ de: 'Die Bank öffnet um neun.' }, { de: 'Er arbeitet bei einer Bank.' }],
      },
    ],
    contextMeaning,
    contextNote: null,
    needsReview: false,
    reviewNote: null,
  })
}

function renderWord(answer: AiWord) {
  render(
    <AiResults
      words={[answer]}
      selectable={false}
      selected={0}
      onSelect={() => {}}
      contextFor={() => 'Die Bank ist aus Holz.'}
    />,
  )
}

describe('AiResults sentence meaning', () => {
  it('shows the sentence-specific meaning alongside the general meanings', () => {
    renderWord(word('نیمکت'))

    expect(screen.getByText('In this sentence')).toBeInTheDocument()
    expect(screen.getByText('“Die Bank ist aus Holz.”')).toBeInTheDocument()
    expect(screen.getByText('نیمکت')).toBeInTheDocument()
    expect(screen.getByText('General meanings')).toBeInTheDocument()
    expect(screen.getByText('بانک')).toBeInTheDocument()
  })

  it('does not repeat a sentence meaning that equals the general one', () => {
    renderWord(word('بانک'))

    expect(screen.queryByText('In this sentence')).toBeNull()
    expect(screen.queryByText('General meanings')).toBeNull()
    expect(screen.getByText('بانک')).toBeInTheDocument()
  })
})
