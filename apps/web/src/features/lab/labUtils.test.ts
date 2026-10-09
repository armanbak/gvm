import { describe, expect, it } from 'vitest'
import {
  cleanLemma,
  detectAdjDirection,
  detectDirection,
  directionLabelFor,
  looksLikeNoun,
  looksLikeVerb,
  splitAffix,
  taskForAdjDirection,
  taskForDirection,
} from './labUtils'

describe('labUtils', () => {
  it('strips a leading article from the lemma', () => {
    expect(cleanLemma('der Tisch')).toBe('Tisch')
    expect(cleanLemma('  die Antwort ')).toBe('Antwort')
    expect(cleanLemma('laufen')).toBe('laufen')
  })

  it('detects infinitives for auto mode', () => {
    expect(looksLikeVerb('laufen')).toBe(true)
    expect(looksLikeVerb('sich beeilen')).toBe(true)
    expect(looksLikeVerb('Antwort')).toBe(false)
    expect(looksLikeVerb('schön')).toBe(false)
  })

  it('auto-detects the direction, explicit modes win', () => {
    expect(detectDirection('laufen', 'auto')).toBe('verb-to-noun')
    expect(detectDirection('Antwort', 'auto')).toBe('noun-to-verb')
    expect(detectDirection('laufen', 'noun-to-verb')).toBe('noun-to-verb')
  })

  it('maps directions to Gemini derive tasks', () => {
    expect(taskForDirection('verb-to-noun')).toBe('derive_noun_from_verb')
    expect(taskForDirection('noun-to-verb')).toBe('derive_verb_from_noun')
  })

  it('splits the animated affix', () => {
    expect(splitAffix('laufen', 'verb-to-noun')).toEqual({ stem: 'lauf', affix: 'en' })
    expect(splitAffix('Besprechung', 'noun-to-verb')).toEqual({ stem: 'Besprech', affix: 'ung' })
    expect(splitAffix('x', 'verb-to-noun')).toEqual({ stem: 'x', affix: '' })
  })

  it('spots capitalised nouns for the adjective tab', () => {
    expect(looksLikeNoun('Wolke')).toBe(true)
    expect(looksLikeNoun('laufen')).toBe(false)
    expect(looksLikeNoun('schön')).toBe(false)
  })

  it('auto-detects the adjective direction, explicit modes win', () => {
    expect(detectAdjDirection('lesen', 'auto')).toBe('to-adjective')
    expect(detectAdjDirection('Wolke', 'auto')).toBe('to-adjective')
    expect(detectAdjDirection('schön', 'auto')).toBe('from-adjective')
    // Known heuristic limit: "golden" ends in -en, so auto reads it as a
    // verb — the explicit modes exist exactly for words like this.
    expect(detectAdjDirection('golden', 'auto')).toBe('to-adjective')
    expect(detectAdjDirection('golden', 'from-adjective')).toBe('from-adjective')
    expect(detectAdjDirection('schön', 'to-adjective')).toBe('to-adjective')
  })

  it('maps adjective directions to Gemini derive tasks', () => {
    expect(taskForAdjDirection('to-adjective')).toBe('derive_adjective')
    expect(taskForAdjDirection('from-adjective')).toBe('derive_from_adjective')
  })

  it('labels history rows per tab', () => {
    expect(directionLabelFor({ kind: 'fade', direction: 'noun-to-verb' })).toBe('Fa → De')
    expect(directionLabelFor({ kind: 'morph', direction: 'verb-to-noun' })).toBe('Verb → Noun')
    expect(directionLabelFor({ kind: 'adjective', direction: 'to-adjective' })).toBe('→ Adjective')
    expect(directionLabelFor({ kind: 'adjective', direction: 'from-adjective' })).toBe(
      'Adjective →',
    )
  })
})
