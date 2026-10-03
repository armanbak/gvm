/**
 * Quiz question builders shared by the UI and the unit tests. Correct answers
 * always come from the learner's own words; wrong options come from a fixed
 * list of frequent verb prepositions, never from other verbs.
 */
import type { Article } from './constants'
import { ARTICLES } from './constants'
import type { StoredWord } from './schemas'

export type Rng = () => number

/** Deterministic Fisher-Yates so tests can inject a seeded rng. */
export function shuffle<T>(items: T[], rng: Rng = Math.random): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const a = out[i]!
    const b = out[j]!
    out[i] = b
    out[j] = a
  }
  return out
}

export interface ArticleQuestion {
  kind: 'article'
  wordId: string
  lemma: string
  correct: Article
  options: Article[]
}

/** Article quiz: every question offers der/die/das, shuffled. */
export function buildArticleQuestions(
  words: StoredWord[],
  count: number,
  rng: Rng = Math.random,
): ArticleQuestion[] {
  const nouns = words.filter((w) => w.type === 'noun')
  return shuffle(nouns, rng)
    .slice(0, count)
    .map((w) => ({
      kind: 'article' as const,
      wordId: w.id,
      lemma: w.lemma,
      correct: w.details.article,
      options: shuffle([...ARTICLES], rng),
    }))
}

export interface VerbPrepSource {
  wordId: string
  meaningId: string
  lemma: string
  mainVerb: string
  /** Grouping stem: the trusted main verb, or the de-prefixed lemma. */
  groupKey: string
  persian: string
  germanExplanation: string
  preposition: string
  prepositionCase: 'akkusativ' | 'dativ'
  examples: string[]
}

export interface VerbPrepQuestion {
  kind: 'verbprep'
  wordId: string
  meaningId: string
  lemma: string
  sentence: string
  correct: string
  options: string[]
}

export function formatPrepOption(preposition: string, prepCase: 'akkusativ' | 'dativ'): string {
  return `${preposition} + ${prepCase === 'akkusativ' ? 'Akkusativ' : 'Dativ'}`
}

export interface VerbPrepositionEntry {
  preposition: string
  cases: ('akkusativ' | 'dativ')[]
}

/**
 * The compact core of frequent verb prepositions that distractors are drawn
 * from: wechsel-präpositionen with both cases, plus the Akkusativ-only `für`
 * and the Dativ-only rest.
 */
export const VERB_PREPOSITIONS: readonly VerbPrepositionEntry[] = [
  { preposition: 'an', cases: ['akkusativ', 'dativ'] },
  { preposition: 'auf', cases: ['akkusativ', 'dativ'] },
  { preposition: 'aus', cases: ['dativ'] },
  { preposition: 'bei', cases: ['dativ'] },
  { preposition: 'für', cases: ['akkusativ'] },
  { preposition: 'in', cases: ['akkusativ', 'dativ'] },
  { preposition: 'mit', cases: ['dativ'] },
  { preposition: 'nach', cases: ['dativ'] },
  { preposition: 'über', cases: ['akkusativ', 'dativ'] },
  { preposition: 'von', cases: ['dativ'] },
  { preposition: 'vor', cases: ['akkusativ', 'dativ'] },
  { preposition: 'zu', cases: ['dativ'] },
]

/** Every canonical "preposition + Case" option string, in list order. */
export function verbPrepOptionPool(): string[] {
  return VERB_PREPOSITIONS.flatMap((entry) =>
    entry.cases.map((prepCase) => formatPrepOption(entry.preposition, prepCase)),
  )
}

/** Replaces the first standalone occurrence of the preposition with a blank. */
export function blankPreposition(sentence: string, preposition: string): string | null {
  const tokens = sentence.split(/(\s+)/)
  let found = false
  const out = tokens.map((token) => {
    if (found || /^\s+$/.test(token)) return token
    const bare = token.replace(/[,;.!?]+$/g, '')
    if (bare.toLowerCase() === preposition.toLowerCase()) {
      found = true
      return '____'
    }
    return token
  })
  return found ? out.join('') : null
}

/**
 * Verb + preposition quiz. Only meanings with a real preposition participate.
 * The correct answer is always the verb's own preposition; every distractor is
 * a canonical preposition+case pair that belongs to no meaning of the same
 * word — so exactly one option is true. Same preposition with the other case
 * stays eligible on purpose: it tests case knowledge.
 */
export function buildVerbPrepQuestions(
  items: VerbPrepSource[],
  count: number,
  rng: Rng = Math.random,
): VerbPrepQuestion[] {
  const canonical = verbPrepOptionPool()
  const ownPairs = new Map<string, Set<string>>()
  for (const item of items) {
    const pairs = ownPairs.get(item.wordId) ?? new Set<string>()
    pairs.add(formatPrepOption(item.preposition, item.prepositionCase))
    ownPairs.set(item.wordId, pairs)
  }
  const questions: VerbPrepQuestion[] = []
  for (const item of shuffle(items, rng)) {
    if (questions.length >= count) break
    const correct = formatPrepOption(item.preposition, item.prepositionCase)
    const forbidden = ownPairs.get(item.wordId) ?? new Set([correct])
    const distractors = shuffle(
      canonical.filter((option) => !forbidden.has(option)),
      rng,
    ).slice(0, 3)
    if (distractors.length < 3) continue
    const sentence = firstBlankedExample(item.examples, item.preposition)
    if (!sentence) continue
    questions.push({
      kind: 'verbprep',
      wordId: item.wordId,
      meaningId: item.meaningId,
      lemma: item.lemma,
      sentence,
      correct,
      options: shuffle([correct, ...distractors], rng),
    })
  }
  return questions
}

function firstBlankedExample(examples: string[], preposition: string): string | null {
  for (const example of examples) {
    const blanked = blankPreposition(example, preposition)
    if (blanked) return blanked
  }
  return null
}

/** Extracts the verb+preposition sources the quiz is built from. */
export function verbPrepSources(words: StoredWord[]): VerbPrepSource[] {
  const out: VerbPrepSource[] = []
  for (const word of words) {
    if (word.type !== 'verb') continue
    word.meanings.forEach((meaning, index) => {
      if (!meaning.preposition || !meaning.prepositionCase) return
      out.push({
        wordId: word.id,
        meaningId: `${word.id}:${index}`,
        lemma: word.lemma,
        mainVerb: word.details.mainVerb,
        groupKey: verbGroupKey(word.lemma, word.details.mainVerb, word.details.isSeparable),
        persian: meaning.persian,
        germanExplanation: meaning.germanExplanation,
        preposition: meaning.preposition,
        prepositionCase: meaning.prepositionCase,
        examples: meaning.examples.map((e) => e.german),
      })
    })
  }
  return out
}

/**
 * Separable verb prefixes. Matching tries the longest first, so compounds win
 * over their parts (`heraus` before `her`, `zurück`/`zusammen` before `zu`).
 */
const SEPARABLE_PREFIX_BASE: readonly string[] = [
  'ab',
  'an',
  'auf',
  'aus',
  'auseinander',
  'bei',
  'dazwischen',
  'ein',
  'empor',
  'entgegen',
  'entlang',
  'fern',
  'fest',
  'fort',
  'frei',
  'gegenüber',
  'gleich',
  'heim',
  'her',
  'heran',
  'herauf',
  'heraus',
  'herbei',
  'herein',
  'hernieder',
  'herüber',
  'herum',
  'herunter',
  'hervor',
  'herzu',
  'hin',
  'hinauf',
  'hinaus',
  'hindurch',
  'hinein',
  'hinüber',
  'hinunter',
  'hinzu',
  'hoch',
  'los',
  'mit',
  'nach',
  'nieder',
  'rück',
  'über',
  'um',
  'unter',
  'voll',
  'vor',
  'vorbei',
  'vorweg',
  'weg',
  'weiter',
  'wider',
  'wieder',
  'zu',
  'zurück',
  'zusammen',
]

export const SEPARABLE_VERB_PREFIXES: readonly string[] = [...SEPARABLE_PREFIX_BASE].sort(
  (a, b) => b.length - a.length,
)

/**
 * The stem a verb groups under. A stored main verb that differs from the lemma
 * is trusted; otherwise a separable verb is de-prefixed (`abgeben` → `geben`),
 * so words with a missing or copy-pasted main verb still land together.
 * Inseparable verbs keep their lemma (`verstehen` never becomes `stehen`).
 */
export function verbGroupKey(lemma: string, mainVerb: string, isSeparable: boolean): string {
  const base = lemma.trim()
  const stored = mainVerb.trim()
  if (stored && stored.toLowerCase() !== base.toLowerCase()) return stored
  if (!isSeparable) return base
  const lower = base.toLowerCase()
  for (const prefix of SEPARABLE_VERB_PREFIXES) {
    if (lower.startsWith(prefix) && lower.length - prefix.length >= 2) {
      return base.slice(prefix.length)
    }
  }
  return base
}
