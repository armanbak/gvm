import { describe, expect, it } from 'vitest'
import {
  cleanLemma,
  detectDirection,
  looksLikeVerb,
  splitAffix,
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
})
