import { describe, expect, it } from 'vitest'
import {
  captionCueSchema,
  detectSeparableVerb,
  findSeparableParticle,
  recombineSeparableVerb,
  videoCaptionsSchema,
} from './video'

describe('caption schemas', () => {
  it('accepts a German track with cues', () => {
    const parsed = videoCaptionsSchema.safeParse({
      videoId: 'dQw4w9WgXcQ',
      title: 'Ein Video',
      tracks: [
        {
          lang: 'de',
          kind: 'manual',
          cues: [{ start: 1.36, end: 3.04, text: 'Hallo Welt' }],
        },
      ],
    })
    expect(parsed.success).toBe(true)
  })

  it('rejects bad video ids and empty cue text', () => {
    expect(
      videoCaptionsSchema.safeParse({ videoId: 'short', title: 'x', tracks: [] }).success,
    ).toBe(false)
    expect(captionCueSchema.safeParse({ start: 0, end: 1, text: '' }).success).toBe(false)
  })
})

describe('separable verbs', () => {
  it('finds the clause-final particle after the stem', () => {
    expect(findSeparableParticle('fange', 'Ich fange morgen an')).toBe('an')
    expect(findSeparableParticle('mache', 'Ich mache das Licht aus')).toBe('aus')
  })

  it('ignores prepositions that look like particles', () => {
    expect(findSeparableParticle('gehe', 'Ich gehe nach Hause')).toBeNull()
    expect(findSeparableParticle('fehlt', 'Das Wort fehlt hier')).toBeNull()
  })

  it('recombines ich-forms and leaves the rest to the AI context', () => {
    expect(recombineSeparableVerb('fange', 'Ich fange morgen an')).toBe('anfangen')
    expect(recombineSeparableVerb('mache', 'Ich mache das Licht aus')).toBe('ausmachen')
    expect(recombineSeparableVerb('fängt', 'Er fängt morgen an')).toBe('anfangen')
    expect(recombineSeparableVerb('fängst', 'Du fängst morgen an')).toBe('anfangen')
    expect(recombineSeparableVerb('fangen', 'Wir fangen morgen an')).toBe('anfangen')
    expect(recombineSeparableVerb('gehe', 'Ich gehe nach Hause')).toBe('gehe')
  })

  it('detects conjugated split verbs automatically', () => {
    expect(detectSeparableVerb('fängt', 'Er fängt morgen an')?.infinitive).toBe('anfangen')
    expect(detectSeparableVerb('rufst', 'Du rufst mich morgen an')?.infinitive).toBe('anrufen')
    expect(detectSeparableVerb('macht', 'Er macht das Licht aus')?.infinitive).toBe('ausmachen')
  })

  it('treats ambiguous prepositions as separable only when clause-final', () => {
    expect(detectSeparableVerb('kommst', 'Kommst du mit')?.infinitive).toBe('mitkommen')
    expect(detectSeparableVerb('gehe', 'Ich gehe nach Hause')).toBeNull()
    expect(detectSeparableVerb('gehe', 'Ich gehe mit dir')).toBeNull()
  })

  it('never recombines nouns or auxiliaries', () => {
    expect(detectSeparableVerb('Licht', 'Mach das Licht aus')).toBeNull()
    expect(detectSeparableVerb('ist', 'Ist das Licht an')).toBeNull()
    expect(findSeparableParticle('fehlt', 'Das Wort fehlt hier')).toBeNull()
  })
})
