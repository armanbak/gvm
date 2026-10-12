import { describe, expect, it } from 'vitest'
import {
  captionCueSchema,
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
    expect(recombineSeparableVerb('fängt', 'Er fängt morgen an')).toBe('fängt')
    expect(recombineSeparableVerb('gehe', 'Ich gehe nach Hause')).toBe('gehe')
  })
})
