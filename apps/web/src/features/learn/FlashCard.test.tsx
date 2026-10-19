import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { nounWord } from '../../test/words'
import { FlashCard } from './FlashCard'

describe('FlashCard', () => {
  it('paints every noun with its article colour', () => {
    const nouns = [
      {
        lemma: 'Bahnhof',
        colour: 'text-der-strong',
        details: { article: 'der', plural: 'Bahnhöfe' },
      },
      {
        lemma: 'Tasche',
        colour: 'text-die-strong',
        details: { article: 'die', plural: 'Taschen' },
      },
      {
        lemma: 'Haus',
        colour: 'text-das-strong',
        details: { article: 'das', plural: 'Häuser' },
      },
    ] as const

    for (const noun of nouns) {
      const { unmount } = render(
        <FlashCard
          word={nounWord({ lemma: noun.lemma, details: noun.details })}
          flipped={false}
          showPersian
          onFlip={() => {}}
          onToggleStar={() => {}}
        />,
      )

      expect(screen.getByText(noun.lemma)).toHaveClass(noun.colour)
      unmount()
    }
  })
})
