import { describe, expect, it } from 'vitest'
import { EXTRACT_SYSTEM_PROMPT, normalizeExtractedWord, type AiExtractItem } from './aiExtract'

function item(word: string, context: string | null): AiExtractItem {
  return { word, context }
}

describe('photo word extraction', () => {
  it('turns a highlighted separable stem into its full infinitive', () => {
    expect(normalizeExtractedWord(item('gebe', 'Ich gebe nicht auf'))).toMatchObject({
      word: 'aufgeben',
      context: 'Ich gebe nicht auf',
    })
    expect(normalizeExtractedWord(item('fange', 'Ich fange morgen an'))).toMatchObject({
      word: 'anfangen',
    })
  })

  it('never joins a preposition that governs a noun or is existential', () => {
    expect(normalizeExtractedWord(item('stehe', 'Ich stehe auf dem Berg'))).toMatchObject({
      word: 'stehe',
    })
    expect(normalizeExtractedWord(item('gehe', 'Ich gehe mit dir'))).toMatchObject({ word: 'gehe' })
    expect(
      normalizeExtractedWord(item('gibt', 'Es gibt auf dieser Welt viele Probleme')),
    ).toMatchObject({ word: 'gibt' })
  })

  it('leaves multi-word phrases and context-free words alone', () => {
    expect(
      normalizeExtractedWord(item('sich freuen über', 'Ich freue mich über das Geschenk')),
    ).toMatchObject({ word: 'sich freuen über' })
    expect(normalizeExtractedWord(item('gebe', null))).toMatchObject({ word: 'gebe' })
  })

  it('keeps a whole highlighted sentence as one entry', () => {
    const sentence = 'Obwohl es regnete, gingen wir spazieren.'
    expect(normalizeExtractedWord(item(sentence, sentence))).toMatchObject({
      word: sentence,
      context: sentence,
    })
  })

  it('tells the model to return phrases and whole sentences, not only words', () => {
    expect(EXTRACT_SYSTEM_PROMPT).toContain('a clause or a whole sentence')
    expect(EXTRACT_SYSTEM_PROMPT).toContain('entire clause or sentence verbatim')
    expect(EXTRACT_SYSTEM_PROMPT).toContain('multi-word phrase')
    expect(EXTRACT_SYSTEM_PROMPT).toContain('Never split a marked phrase')
  })

  it('tells the model about separable verbs and fixed prepositions', () => {
    expect(EXTRACT_SYSTEM_PROMPT).toContain('trennbare Verben')
    expect(EXTRACT_SYSTEM_PROMPT).toContain('aufgeben')
    expect(EXTRACT_SYSTEM_PROMPT).toContain('anfangen')
    expect(EXTRACT_SYSTEM_PROMPT).toContain('sich freuen über')
    expect(EXTRACT_SYSTEM_PROMPT).toContain('sich freuen auf')
    expect(EXTRACT_SYSTEM_PROMPT).toContain('es gibt')
  })
})
