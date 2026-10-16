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

  it('ignores mid-clause prepositions but keeps the true final particle', () => {
    expect(detectSeparableVerb('stehe', 'Ich stehe auf dem Berg')).toBeNull()
    expect(detectSeparableVerb('gehe', 'Ich gehe zu dem Haus')).toBeNull()
    expect(detectSeparableVerb('warte', 'Ich warte auf dich')).toBeNull()
    expect(detectSeparableVerb('fange', 'Ich fange mit dem Training an')?.infinitive).toBe('anfangen')
    expect(detectSeparableVerb('macht', 'Er macht das mit Freude aus')?.infinitive).toBe('ausmachen')
    expect(detectSeparableVerb('fange', 'Ich fange morgen an weil ich muss')?.infinitive).toBe(
      'anfangen',
    )
    expect(detectSeparableVerb('macht', 'Er macht das Licht aus und geht')?.infinitive).toBe(
      'ausmachen',
    )
  })

  it('prefers the tapped cue over trailing neighbour cues', () => {
    expect(
      detectSeparableVerb('fange', 'Ich fange morgen an Gute Nacht', 'Ich fange morgen an')
        ?.infinitive,
    ).toBe('anfangen')
  })

  it('spells e/i-Wechsel infinitives correctly', () => {
    expect(detectSeparableVerb('gibt', 'Er gibt das Rauchen auf')?.infinitive).toBe('aufgeben')
    expect(detectSeparableVerb('liest', 'Er liest das Buch vor')?.infinitive).toBe('vorlesen')
    expect(detectSeparableVerb('sieht', 'Er sieht mich an')?.infinitive).toBe('ansehen')
    expect(detectSeparableVerb('nimmt', 'Er nimmt den Hut ab')?.infinitive).toBe('abnehmen')
    expect(detectSeparableVerb('spricht', 'Er spricht das Wort aus')?.infinitive).toBe(
      'aussprechen',
    )
    expect(detectSeparableVerb('stiehlt', 'Er stiehlt das Geld mit')?.infinitive).toBe(
      'mitstehlen',
    )
    expect(detectSeparableVerb('befiehlt', 'Der Chef befiehlt es an')?.infinitive).toBe(
      'anbefehlen',
    )
    expect(detectSeparableVerb('empfiehlt', 'Sie empfiehlt das Buch weiter')?.infinitive).toBe(
      'weiterempfehlen',
    )
  })

  it('finds splits for stems starting with an umlaut', () => {
    expect(detectSeparableVerb('ändert', 'Er ändert den Plan ab')?.infinitive).toBe('abändern')
    expect(detectSeparableVerb('übe', 'Ich übe das Lied ein')?.infinitive).toBe('einüben')
  })

  it('never splits existential "es gibt"', () => {
    expect(detectSeparableVerb('gibt', 'Es gibt auf dieser Welt viele Probleme')).toBeNull()
    expect(detectSeparableVerb('gibt', 'Es gibt auf dieser Seite einen Fehler')).toBeNull()
    // …while personal-subject "aufgeben" still splits.
    expect(detectSeparableVerb('gibt', 'Er gibt das Rauchen auf')?.infinitive).toBe('aufgeben')
  })

  it('finds splits across subtitle line breaks', () => {
    // Verb and particle live on different cues; a trailing third cue must
    // not bury the particle.
    expect(
      detectSeparableVerb(
        'fange',
        'Ich fange morgen mit dem Training an Gute Nacht Freunde',
        'Ich fange morgen',
        'mit dem Training an',
      )?.infinitive,
    ).toBe('anfangen')
    // Same-cue split still wins when the next cue starts a new sentence.
    expect(
      detectSeparableVerb(
        'fange',
        'Ich fange morgen an Gute Nacht Freunde',
        'Ich fange morgen an',
        'Gute Nacht Freunde',
      )?.infinitive,
    ).toBe('anfangen')
    // A preposition split across the break stays a preposition.
    expect(
      detectSeparableVerb('warte', 'Ich warte auf dich schon lange', 'Ich warte', 'auf dich schon lange'),
    ).toBeNull()
    expect(
      detectSeparableVerb('gehe', 'Ich gehe mit dir nach Hause', 'Ich gehe', 'mit dir nach Hause'),
    ).toBeNull()
  })
})
