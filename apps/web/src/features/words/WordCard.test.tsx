import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { StoredWord } from '@wortschatz/shared'
import { nounWord, verbWord } from '../../test/words'
import { WordCard } from './WordCard'

const TWO_MEANINGS: StoredWord['meanings'] = [
  {
    persian: 'میز',
    germanExplanation: 'Möbel zum Schreiben und Essen.',
    persianNote: null,
    preposition: null,
    prepositionCase: null,
    isMain: true,
    similarWords: [],
    examples: [{ german: 'Der Tisch ist neu.' }],
  },
  {
    persian: 'میز غذاخوری',
    germanExplanation: 'Der Ort, an dem gegessen wird.',
    persianNote: 'auch: Tafel',
    preposition: null,
    prepositionCase: null,
    isMain: false,
    similarWords: [],
    examples: [
      { german: 'Der Tisch ist gedeckt.' },
      { german: 'Wir essen am Tisch.' },
    ],
  },
]

function Path() {
  const location = useLocation()
  return <div data-testid="path">{location.pathname}</div>
}

interface Harness {
  word: StoredWord
  onToggleSelect: ReturnType<typeof vi.fn>
  onAction: ReturnType<typeof vi.fn>
  onSetMain: ReturnType<typeof vi.fn>
}

function setup(
  options: {
    word?: StoredWord
    selectMode?: boolean
    selected?: boolean
    inSection?: boolean
    inCategory?: boolean
    showPersian?: boolean
  } = {},
): Harness {
  const onToggleSelect = vi.fn()
  const onAction = vi.fn()
  const onSetMain = vi.fn()
  const word =
    options.word ??
    nounWord({ lemma: 'Tasche', details: { article: 'die', plural: 'Taschen' } })

  render(
    <MemoryRouter initialEntries={['/library']}>
      <Path />
      <ul>
        <WordCard
          word={word}
          showPersian={options.showPersian ?? true}
          selectMode={options.selectMode ?? false}
          selected={options.selected ?? false}
          inSection={options.inSection ?? false}
          inCategory={options.inCategory ?? false}
          onToggleSelect={onToggleSelect}
          onAction={onAction}
          onSetMain={onSetMain}
        />
      </ul>
    </MemoryRouter>,
  )
  return { word, onToggleSelect, onAction, onSetMain }
}

function card(): HTMLElement {
  const node = document.querySelector('[data-selectable]')
  if (!node) throw new Error('card not rendered')
  return node as HTMLElement
}

describe('WordCard', () => {
  it('keeps badges and actions on the top row with the lemma below', () => {
    setup()

    const lemma = screen.getByRole('heading', { name: 'Tasche' })
    const star = screen.getByRole('button', { name: 'Star Tasche' })
    const badge = screen.getByText('die')
    // Both the badge and the actions come before the lemma in reading order.
    expect(badge.compareDocumentPosition(lemma) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(star.compareDocumentPosition(lemma) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // The lemma is a full-width row of its own, not squeezed beside buttons.
    expect(lemma.parentElement?.className).not.toContain('flex-row')
  })

  it('shows the level badge on the top row, before the lemma', () => {
    setup()

    const level = screen.getByLabelText('Level A1')
    expect(level).toHaveTextContent('A1')
    const lemma = screen.getByRole('heading', { name: 'Tasche' })
    expect(level.compareDocumentPosition(lemma) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('renders verb forms as labelled grammar blocks', () => {
    setup({ word: verbWord({}) })

    const praeteritum = screen.getByText('Präteritum')
    expect(praeteritum.tagName).toBe('DT')
    expect(praeteritum.className).toContain('uppercase')
    expect(screen.getByText('wartete')).toBeInTheDocument()
    expect(screen.getByText('Partizip II')).toBeInTheDocument()
    expect(screen.getByText('haben gewartet')).toBeInTheDocument()
  })

  it('shows similar words as a “Don’t confuse with” section', () => {
    setup({
      word: nounWord({
        lemma: 'Haus',
        details: { article: 'das', plural: 'Häuser' },
        meanings: [
          {
            persian: 'خانه',
            germanExplanation: 'Ein Gebäude zum Wohnen.',
            persianNote: null,
            preposition: null,
            prepositionCase: null,
            isMain: true,
            similarWords: [{ word: 'Heim', differenceFa: 'احساساتی‌تر است.' }],
            examples: [
              { german: 'Das Haus ist groß.' },
              { german: 'Wir kaufen ein Haus.' },
            ],
          },
        ],
      }),
    })

    expect(screen.getByText('Don’t confuse with')).toBeInTheDocument()
    expect(screen.getByText('Heim')).toBeInTheDocument()
    expect(screen.getByText('احساساتی‌تر است.')).toBeInTheDocument()
  })

  it('names the article once, in its own badge and its own colour', () => {
    setup()
    const badges = screen.getAllByText('die')
    expect(badges).toHaveLength(1)
    expect(badges[0]).toHaveAttribute('aria-label', 'Article die')
    expect(badges[0]!.className).toContain('text-die-strong')
    expect(card().className).toContain('border-l-die-strong')

    const lemma = screen.getByRole('heading', { name: 'Tasche' })
    expect(lemma).toHaveTextContent('Tasche')
    expect(lemma.textContent).not.toMatch(/\b(die|der|das)\b/i)
  })

  it('wraps a long lemma onto two lines instead of cutting it off', () => {
    setup({
      word: nounWord({
        lemma: 'Donaudampfschifffahrtsgesellschaftskapitän',
        details: { article: 'der', plural: 'Donaudampfschifffahrtsgesellschaftskapitäne' },
      }),
    })

    const lemma = screen.getByRole('heading', { name: 'Donaudampfschifffahrtsgesellschaftskapitän' })
    expect(lemma).toHaveClass('line-clamp-2')
    expect(lemma.className).not.toContain('truncate')
  })

  it('renders meta facts as stacked label-value rows', () => {
    setup({
      word: nounWord({
        lemma: 'Haus',
        details: { article: 'das', plural: 'Häuser' },
      }),
    })

    expect(screen.getByText('Plural')).toBeInTheDocument()
    expect(screen.getByText('Häuser')).toBeInTheDocument()
    expect(screen.queryByText('Genitive')).toBeNull()
  })

  it('paints every noun with its article colour', () => {
    const nouns = [
      {
        article: 'der',
        lemma: 'Bahnhof',
        colour: 'text-der-strong',
        details: { article: 'der', plural: 'Bahnhöfe' },
      },
      {
        article: 'die',
        lemma: 'Tasche',
        colour: 'text-die-strong',
        details: { article: 'die', plural: 'Taschen' },
      },
      {
        article: 'das',
        lemma: 'Haus',
        colour: 'text-das-strong',
        details: { article: 'das', plural: 'Häuser' },
      },
    ] as const

    for (const noun of nouns) {
      const { unmount } = render(
        <MemoryRouter initialEntries={['/library']}>
          <Path />
          <ul>
            <WordCard
              word={nounWord({ lemma: noun.lemma, details: noun.details })}
              showPersian
              selectMode={false}
              selected={false}
              inSection={false}
              onToggleSelect={() => {}}
              onAction={() => {}}
              onSetMain={() => {}}
            />
          </ul>
        </MemoryRouter>,
      )

      expect(screen.getByRole('heading', { name: noun.lemma })).toHaveClass(noun.colour)
      unmount()
    }
  })

  it('renders every meaning with every example', () => {
    setup({ word: nounWord({ lemma: 'Tisch', meanings: TWO_MEANINGS }) })

    expect(screen.getByText('Möbel zum Schreiben und Essen.')).toBeInTheDocument()
    expect(screen.getByText('Der Ort, an dem gegessen wird.')).toBeInTheDocument()
    expect(screen.getByText('auch: Tafel')).toBeInTheDocument()
    expect(screen.getByText('Der Tisch ist neu.')).toBeInTheDocument()
    expect(screen.getByText('Der Tisch ist gedeckt.')).toBeInTheDocument()
    expect(screen.getByText('Wir essen am Tisch.')).toBeInTheDocument()
    expect(screen.getByText('2 meanings')).toBeInTheDocument()
    expect(screen.getAllByText('Examples')).toHaveLength(2)
  })

  it('shows a saved sentence note in the card', () => {
    setup({
      word: nounWord({
        notes: 'In this sentence: “Die Bank ist aus Holz.” — نیمکت\nمقعد پارک',
      }),
    })

    expect(screen.getByText('In this sentence')).toBeInTheDocument()
    expect(screen.getByText('“Die Bank ist aus Holz.”')).toBeInTheDocument()
    expect(screen.getByText('نیمکت')).toBeInTheDocument()
    expect(screen.getByText('مقعد پارک')).toBeInTheDocument()
  })

  it('hides a Persian note while Persian is turned off', () => {
    setup({
      showPersian: false,
      word: nounWord({
        notes: 'In this sentence: “Die Bank ist aus Holz.” — نیمکت',
      }),
    })

    expect(screen.getByText('Note hidden')).toBeInTheDocument()
    expect(screen.queryByText('نیمکت')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Show the note' }))
    expect(screen.getByText('نیمکت')).toBeInTheDocument()
    expect(screen.queryByText('Note hidden')).toBeNull()
  })

  it('keeps a German-only note visible while Persian is turned off', () => {
    setup({
      showPersian: false,
      word: nounWord({ notes: 'Seen at the station.' }),
    })

    expect(screen.getByText('Seen at the station.')).toBeInTheDocument()
    expect(screen.queryByText('Note hidden')).toBeNull()
  })

  it('separates meanings into sub-cards with boxed examples instead of a side line', () => {
    setup({ word: nounWord({ lemma: 'Tisch', meanings: TWO_MEANINGS }) })

    expect(screen.getByText('Main')).toBeInTheDocument()
    expect(document.querySelector('.border-l-2')).toBeNull()
  })

  it('renders Persian right-to-left and right-aligned', () => {
    setup({ word: nounWord({ lemma: 'Tisch', meanings: TWO_MEANINGS }) })
    const lines = screen.getAllByText('میز')
    expect(lines.length).toBeGreaterThan(0)
    for (const line of lines) {
      expect(line).toHaveAttribute('dir', 'rtl')
      expect(line).toHaveAttribute('lang', 'fa')
      expect(line).toHaveClass('text-right')
    }
  })

  it('never navigates when the card itself is clicked', () => {
    setup()
    fireEvent.click(card())
    fireEvent.click(screen.getByRole('heading', { name: 'Tasche' }))
    expect(screen.getByTestId('path')).toHaveTextContent('/library')
  })

  it('toggles selection only from the body in select mode', () => {
    const { word, onToggleSelect, onAction } = setup({ selectMode: true })
    fireEvent.click(card())
    expect(onToggleSelect).toHaveBeenCalledTimes(1)
    expect(onToggleSelect).toHaveBeenCalledWith(word.id)

    fireEvent.click(screen.getByRole('button', { name: `Edit ${word.lemma}` }))
    expect(onToggleSelect).toHaveBeenCalledTimes(1)
    expect(onAction).toHaveBeenCalledWith('edit', word)
  })

  it('offers the edit button and the whole action menu', async () => {
    const { word } = setup()
    expect(screen.getByRole('button', { name: `Edit ${word.lemma}` })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: `Star ${word.lemma}` })).toBeInTheDocument()

    fireEvent.keyDown(screen.getByRole('button', { name: `Actions for ${word.lemma}` }), {
      key: 'Enter',
    })
    const menu = await screen.findByRole('menu')
    for (const label of [
      'Edit',
      'Regenerate with AI',
      'Mark important',
      'Mark known',
      'Copy to section',
      'Smart delete',
      'Delete everywhere',
      'Copy word',
    ]) {
      expect(within(menu).getByRole('menuitem', { name: label })).toBeInTheDocument()
    }
    expect(within(menu).queryByRole('menuitem', { name: 'Move to section' })).toBeNull()
    expect(within(menu).queryByRole('menuitem', { name: 'Remove from this section' })).toBeNull()
  })

  it('adds "Move to section" and "Remove from this section" inside a section', async () => {
    setup({ inSection: true })
    fireEvent.keyDown(screen.getByRole('button', { name: 'Actions for Tasche' }), { key: 'Enter' })
    const menu = await screen.findByRole('menu')
    expect(
      within(menu).getByRole('menuitem', { name: 'Move to section' }),
    ).toBeInTheDocument()
    expect(
      within(menu).getByRole('menuitem', { name: 'Remove from this section' }),
    ).toBeInTheDocument()
  })

  it('adds "Move to section" inside a category but no "Remove from this section"', async () => {
    setup({ inCategory: true })
    fireEvent.keyDown(screen.getByRole('button', { name: 'Actions for Tasche' }), { key: 'Enter' })
    const menu = await screen.findByRole('menu')
    expect(
      within(menu).getByRole('menuitem', { name: 'Move to section' }),
    ).toBeInTheDocument()
    expect(
      within(menu).queryByRole('menuitem', { name: 'Remove from this section' }),
    ).toBeNull()
  })

  it('marks a chosen meaning as the main one', async () => {
    const { word, onSetMain } = setup({
      word: nounWord({ lemma: 'Tisch', meanings: TWO_MEANINGS }),
    })
    const buttons = screen.getAllByRole('button', {
      name: `Use meaning 2 as the main meaning of ${word.lemma}`,
    })
    fireEvent.click(buttons[0]!)
    await waitFor(() => expect(onSetMain).toHaveBeenCalledWith(word, 1))
  })
})
