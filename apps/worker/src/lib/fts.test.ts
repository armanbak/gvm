import { describe, expect, it } from 'vitest'
import { buildFtsText, toFtsLemmaQuery, toFtsQuery } from './fts'
import type { Word } from '@wortschatz/shared'

const word = {
  type: 'noun',
  lemma: 'der Bahnhof',
  cefrLevel: 'A1',
  isImportant: false,
  knownStatus: 'unknown',
  notes: null,
  details: { article: 'der', plural: 'die Bahnhöfe', genitive: null },
  meanings: [
    {
      persian: 'ایستگاه قطار',
      germanExplanation: 'Der Ort, wo Züge halten.',
      persianNote: null,
      preposition: null,
      prepositionCase: null,
      isMain: true,
      examples: [
        { german: 'Ich warte am Bahnhof.' },
        { german: 'Der Bahnhof ist nah.' },
      ],
    },
  ],
} as unknown as Word

describe('buildFtsText', () => {
  it('concatenates meanings and examples per column', () => {
    expect(buildFtsText(word)).toEqual({
      lemma: 'der Bahnhof',
      persian: 'ایستگاه قطار',
      german: 'Der Ort, wo Züge halten.',
      examples: 'Ich warte am Bahnhof. Der Bahnhof ist nah.',
    })
  })
})

describe('toFtsQuery', () => {
  it('prefixes the last token so a partial word still matches', () => {
    expect(toFtsQuery('bahn')).toBe('bahn*')
    expect(toFtsQuery('der bahnh')).toBe('der AND bahnh*')
  })

  it('neutralises punctuation and SQL-looking input', () => {
    expect(toFtsQuery('" OR 1=1 --')).toBe('or AND 1 AND 1*')
    expect(toFtsQuery('* * * ( ) :')).toBeNull()
    expect(toFtsQuery("bahn'f; DROP TABLE")).toBe('bahn AND f AND drop AND table*')
  })

  it('accepts Persian tokens', () => {
    expect(toFtsQuery('ایستگاه')).toBe('ایستگاه*')
  })

  it('caps runaway queries at eight tokens', () => {
    const query = toFtsQuery('a b c d e f g h i j')
    expect(query?.split(' AND ')).toHaveLength(8)
  })
})

describe('toFtsLemmaQuery', () => {
  it('scopes every token to the lemma column', () => {
    expect(toFtsLemmaQuery('bahn')).toBe('{lemma} : bahn*')
    expect(toFtsLemmaQuery('der bahnh')).toBe('{lemma} : der AND {lemma} : bahnh*')
  })

  it('returns null for punctuation-only input', () => {
    expect(toFtsLemmaQuery('* * * ( ) :')).toBeNull()
  })
})
