import type { z } from 'zod'
import { meaningSchema } from './schemas'

export function example(german = 'Ein Satz mit dem Wort.') {
  return { german, persian: 'جمله‌ای با این واژه' }
}

export function meaning(overrides: Partial<z.input<typeof meaningSchema>> = {}) {
  return {
    persian: 'معنی اصلی',
    germanExplanation: 'Die Grundbedeutung des Wortes.',
    persianNote: null,
    preposition: null,
    prepositionCase: null,
    isMain: true,
    examples: [example('Ich benutze das Wort im Satz.'), example('Noch ein Beispiel im Satz.')],
    ...overrides,
  }
}

export function noun(overrides: Record<string, unknown> = {}) {
  return {
    type: 'noun',
    lemma: 'der Bahnhof',
    cefrLevel: 'A1',
    isImportant: false,
    knownStatus: 'unknown',
    notes: null,
    details: { article: 'der', plural: 'die Bahnhöfe', genitive: 'des Bahnhofs' },
    meanings: [meaning()],
    ...overrides,
  }
}

export function verb(overrides: Record<string, unknown> = {}) {
  return {
    type: 'verb',
    lemma: 'warten',
    cefrLevel: 'A2',
    isImportant: false,
    knownStatus: 'unknown',
    notes: null,
    details: {
      mainVerb: 'warten',
      praeteritum: 'wartete',
      partizipPerfekt: 'gewartet',
      auxiliary: 'haben',
      isReflexive: false,
      reflexiveCase: null,
      isSeparable: false,
    },
    meanings: [meaning()],
    ...overrides,
  }
}
