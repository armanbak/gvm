import { describe, expect, it } from 'vitest'
import { aiRequestSchema, aiWordSchema } from './ai'
import { aiReviewResponseSchema } from './aiReview'
import { aiSpeechResponseSchema } from './aiSpeech'
import {
  BASE_FORM_RULE,
  CLASSIC_SYSTEM_PROMPT,
  FLEXIBILITY_RULE,
  FORM_HINTS_RULE,
  GERMAN_VERB_RULES,
  GRAMMAR_SYSTEM_PROMPT,
  INFINITIVE_RULE,
  INSTANT_FORM_HINTS_RULE,
  PERSIAN_BATCH_FORM_HINTS_SYSTEM_PROMPT,
  PERSIAN_BATCH_SYSTEM_PROMPT,
  PERSIAN_ONLY_FORM_HINTS_SYSTEM_PROMPT,
  PERSIAN_ONLY_SYSTEM_PROMPT,
  REVIEW_SYSTEM_PROMPT,
  SPEAK_SYSTEM_PROMPT,
  STRICT_INPUT_RULE,
  SYSTEM_PROMPT,
  fullPrompt,
  systemPromptFor,
  taskBlock,
} from './prompt'

describe('system prompt', () => {
  it('caps answers at five words and forbids truncation', () => {
    expect(SYSTEM_PROMPT).toContain('at most 5 words')
    expect(SYSTEM_PROMPT).toContain('Never truncate the JSON')
  })

  it('shows full noun and verb examples that validate against the word schema', () => {
    expect(SYSTEM_PROMPT).toContain('FULL EXAMPLE 1')
    expect(SYSTEM_PROMPT).toContain('FULL EXAMPLE 2')
    expect(SYSTEM_PROMPT).toContain('REQUIRED FIELDS')
    for (const marker of ['FULL EXAMPLE 1', 'FULL EXAMPLE 2']) {
      const exampleMarker = SYSTEM_PROMPT.indexOf(marker)
      const afterMarker = SYSTEM_PROMPT.slice(exampleMarker)
      const docStart = afterMarker.indexOf('{')
      const selfCheck = afterMarker.indexOf('SELF-CHECK BEFORE ANSWERING')
      // The next example (or the self-check) ends this document.
      const nextMarker = afterMarker.indexOf('FULL EXAMPLE', 1)
      const docLimit = nextMarker === -1 || nextMarker > selfCheck ? selfCheck : nextMarker
      const docEnd = afterMarker.slice(0, docLimit).lastIndexOf('}')
      const parsed = JSON.parse(afterMarker.slice(docStart, docEnd + 1)) as {
        words: unknown[]
      }
      expect(parsed.words).toHaveLength(1)
      expect(aiWordSchema.safeParse(parsed.words[0]).success).toBe(true)
    }
  })

  it('keeps its self-check in step with the requested example count', () => {
    expect(SYSTEM_PROMPT).toContain('the requested number of examples per meaning')
    expect(SYSTEM_PROMPT).toContain('never fewer than 2')
    expect(SYSTEM_PROMPT).toContain('"similarWords" has 1-3 entries')
    expect(SYSTEM_PROMPT).not.toContain('at least 2 examples per meaning')
  })

  it('forbids text outside the JSON document', () => {
    expect(SYSTEM_PROMPT).toContain('No markdown fences')
    expect(
      SYSTEM_PROMPT.includes('never emit words outside JSON') ||
        SYSTEM_PROMPT.includes('Never write the remaining words'),
    ).toBe(true)
  })

  it('switches between the detailed and classic prompts', () => {
    expect(CLASSIC_SYSTEM_PROMPT).toContain('at most 10 words')
    expect(CLASSIC_SYSTEM_PROMPT).not.toContain('similarWords')
    expect(systemPromptFor('generate')).toBe(SYSTEM_PROMPT)
    expect(systemPromptFor('generate', 'detailed')).toBe(SYSTEM_PROMPT)
    expect(systemPromptFor('generate', 'classic')).toBe(CLASSIC_SYSTEM_PROMPT)
    expect(systemPromptFor('review_text', 'classic')).toBe(REVIEW_SYSTEM_PROMPT)
    expect(fullPrompt('generate', { words: ['Haus'] })).toContain('at most 5 words')
    expect(fullPrompt('generate', { words: ['Haus'], promptVersion: 'classic' })).toContain(
      'at most 10 words',
    )
  })

  it('leaves lengths at their defaults unless the reader changes them', () => {
    expect(taskBlock('generate', { words: ['Haus'] })).not.toContain('LENGTH OVERRIDES')
    expect(
      taskBlock('generate', {
        words: ['Haus'],
        examplesPerMeaning: 3,
        exampleLength: 'medium',
        explanationSentences: 2,
      }),
    ).not.toContain('LENGTH OVERRIDES')
  })

  it('overrides entry lengths for word tasks only', () => {
    const block = taskBlock('generate', {
      words: ['Haus'],
      examplesPerMeaning: 2,
      exampleLength: 'short',
      explanationSentences: 1,
    })
    expect(block).toContain('LENGTH OVERRIDES')
    expect(block).toContain('exactly 2 examples per meaning')
    expect(block).toContain('8-12 words')
    expect(block).toContain('1 short sentence')
    expect(
      taskBlock('generate', {
        words: ['Haus'],
        promptVersion: 'classic',
        examplesPerMeaning: 2,
      }),
    ).not.toContain('LENGTH OVERRIDES')
    expect(taskBlock('review_text', { text: 'Hallo', examplesPerMeaning: 2 })).not.toContain(
      'LENGTH OVERRIDES',
    )
  })
})

describe('adjective derivations', () => {
  it('builds task blocks naming the word', () => {
    expect(taskBlock('derive_adjective', { lemma: 'lesen' })).toContain('WORD: lesen')
    expect(taskBlock('derive_from_adjective', { lemma: 'schön' })).toContain('ADJECTIVE: schön')
  })

  it('requires a lemma in the request schema', () => {
    for (const task of ['derive_adjective', 'derive_from_adjective'] as const) {
      expect(aiRequestSchema.safeParse({ task, lemma: 'schön' }).success).toBe(true)
      expect(aiRequestSchema.safeParse({ task, lemma: '  ' }).success).toBe(false)
      expect(aiRequestSchema.safeParse({ task }).success).toBe(false)
    }
  })
})

describe('translate_from_persian', () => {
  it('builds a task block carrying the Persian word', () => {
    const block = taskBlock('translate_from_persian', { persian: 'دوست داشتن' })
    expect(block).toContain('PERSIAN: دوست داشتن')
    expect(block).toContain('German translations')
  })

  it('tells selections to recombine separable verbs and explain the sentence sense', () => {
    const block = taskBlock('meaning_for_selection', {
      selection: 'fange',
      context: 'Ich fange morgen an',
    })
    expect(block).toContain('SELECTION: fange')
    expect(block).toContain('SEPARABLE RULE')
    expect(block).toContain('anfangen')
    expect(block).toContain('contextMeaning')
    expect(block).toContain('contextNote')
  })

  it('tells the Persian bubble to translate exactly the selection in the tapped line', () => {
    const block = taskBlock('persian_only', {
      selection: 'fange',
      context: 'Ich fange morgen an',
      cue: 'Ich fange morgen an',
    })
    expect(block).toContain('SELECTION: fange')
    expect(block).toContain('TAPPED LINE: Ich fange morgen an')
    expect(block).toContain('not its general dictionary meaning')
    expect(block).toContain('not the meaning of another word in the line')
    expect(block).toContain('Translate only SELECTION')
    expect(block).toContain('separable verb')
    // The task block must not weaken the system rule into "may be included":
    // a stranded prefix or fixed preposition is part of the verb's meaning.
    expect(block).toContain('belong to its meaning even when they are separate words')
    expect(block).toContain('phrase')
    expect(block).not.toContain('SEPARABLE RULE')
    expect(block).not.toContain('overrule')
  })

  it('asks the instant bubble for a sentence meaning and its explanation', () => {
    expect(systemPromptFor('persian_only')).toBe(PERSIAN_ONLY_SYSTEM_PROMPT)
    expect(PERSIAN_ONLY_SYSTEM_PROMPT).toContain(
      '{"persian": string|null, "persianNote": string|null}',
    )
    expect(PERSIAN_ONLY_SYSTEM_PROMPT).toContain('never its general dictionary meaning')
    expect(PERSIAN_ONLY_SYSTEM_PROMPT).toContain('never the meaning of a different word')
    expect(PERSIAN_ONLY_SYSTEM_PROMPT).toContain('never a grammar note')
    expect(PERSIAN_ONLY_SYSTEM_PROMPT).toContain('meaning explanation, never a grammar note')
    expect(PERSIAN_ONLY_SYSTEM_PROMPT).toContain('Do not talk about case, tense')
    expect(PERSIAN_ONLY_SYSTEM_PROMPT).toContain('shortest natural Persian phrase')
    expect(PERSIAN_ONLY_SYSTEM_PROMPT).toContain('fixed expression or an idiom')
    expect(PERSIAN_ONLY_SYSTEM_PROMPT).toContain(
      'The app does not pre-analyse or recombine the verb',
    )
    // The model must translate the full verb, not the bare stem, when the
    // tapped line strands a separable prefix or supplies a fixed preposition.
    expect(PERSIAN_ONLY_SYSTEM_PROMPT).toContain('never the bare "fangen"')
    expect(PERSIAN_ONLY_SYSTEM_PROMPT).toContain('A fixed preposition also belongs')
    expect(PERSIAN_ONLY_SYSTEM_PROMPT).toContain('include their meaning')
    expect(PERSIAN_ONLY_SYSTEM_PROMPT).toContain('"persianNote"')
    const block = taskBlock('persian_only', {
      selection: 'Bank',
      cue: 'Ich sitze auf der Bank',
    })
    expect(block).toContain('not a grammar note')
    expect(block).toContain('not its general dictionary meaning')
    expect(block).toContain('"persianNote"')
    expect(block).toContain('never a grammar explanation')
  })

  it('keeps the tapped line separate from the wider surrounding context', () => {
    const block = taskBlock('persian_only', {
      selection: 'Bank',
      context: 'Die Bank ist aus Holz. Ich setze mich.',
      cue: 'Die Bank ist aus Holz.',
    })
    expect(block).toContain('TAPPED LINE: Die Bank ist aus Holz.')
    expect(block).toContain('SURROUNDING CONTEXT: Die Bank ist aus Holz. Ich setze mich.')
  })

  it('uses the compact batch prompt for prefetch and keeps the level rules', () => {
    expect(systemPromptFor('persian_batch')).toBe(PERSIAN_BATCH_SYSTEM_PROMPT)
    expect(PERSIAN_BATCH_SYSTEM_PROMPT).toContain('CEFR lexicographer')
    expect(PERSIAN_BATCH_SYSTEM_PROMPT).toContain('same order')
    expect(PERSIAN_BATCH_SYSTEM_PROMPT).toContain('ی and ک')
    expect(PERSIAN_BATCH_SYSTEM_PROMPT).toContain('no grammar notes')
    expect(PERSIAN_BATCH_SYSTEM_PROMPT).toContain('"persianNote"')
    expect(PERSIAN_BATCH_SYSTEM_PROMPT).toContain('meaning explanation, never a grammar note')
    expect(PERSIAN_BATCH_SYSTEM_PROMPT).toContain('never the meaning of a different word')
    expect(PERSIAN_BATCH_SYSTEM_PROMPT).toContain('fixed expression or an idiom')
    expect(PERSIAN_BATCH_SYSTEM_PROMPT).toContain('does not pre-analyse or recombine the verb')
  })

  it('lists selections and contexts for prefetch batches', () => {
    const block = taskBlock('persian_batch', {
      words: ['anfangen', 'Bank'],
      contexts: ['Ich fange morgen an', 'Ich sitze auf der Bank'],
    })
    expect(block).toContain('1. anfangen — context: Ich fange morgen an')
    expect(block).toContain('2. Bank — context: Ich sitze auf der Bank')
    expect(block).toContain('exactly 2 items')
    expect(block).toContain('CEFR level')
  })

  it('gives every batch item its own tapped line next to the wider context', () => {
    const block = taskBlock('persian_batch', {
      words: ['anfangen', 'Bank'],
      contexts: [
        'Gestern war ich müde. Ich fange morgen an.',
        'Die Bank ist aus Holz. Ich setze mich.',
      ],
      cues: ['Ich fange morgen an.', 'Die Bank ist aus Holz.'],
    })
    expect(block).toContain(
      '1. anfangen — tapped line: Ich fange morgen an. — surrounding context: Gestern war ich müde. Ich fange morgen an.',
    )
    expect(block).toContain(
      '2. Bank — tapped line: Die Bank ist aus Holz. — surrounding context: Die Bank ist aus Holz. Ich setze mich.',
    )
  })

  it('accepts aligned persian batch contexts and rejects ragged ones', () => {
    expect(
      aiRequestSchema.safeParse({
        task: 'persian_batch',
        words: ['Haus'],
        contexts: ['Das Haus ist groß.'],
      }).success,
    ).toBe(true)
    expect(aiRequestSchema.safeParse({ task: 'persian_batch', words: [] }).success).toBe(false)
    expect(
      aiRequestSchema.safeParse({
        task: 'persian_batch',
        words: ['Haus', 'Baum'],
        contexts: ['Nur einer.'],
      }).success,
    ).toBe(false)
  })

  it('lists per-word contexts for batched generate requests', () => {
    const block = taskBlock('generate', {
      words: ['anfangen', 'Bank'],
      contexts: ['Ich fange morgen an', 'Ich sitze auf der Bank'],
    })
    expect(block).toContain('1. anfangen — context: Ich fange morgen an')
    expect(block).toContain('2. Bank — context: Ich sitze auf der Bank')
    expect(block).toContain('pick the correct sense')
    expect(block).toContain('contextMeaning')
  })

  it('keeps the legacy word list when no contexts travel along', () => {
    expect(taskBlock('generate', { words: ['Haus', 'Baum'] })).toContain('WORDS: Haus, Baum')
  })

  it('accepts aligned contexts and rejects ragged ones', () => {
    expect(
      aiRequestSchema.safeParse({ task: 'generate', words: ['Haus'], contexts: ['Ein Satz.'] })
        .success,
    ).toBe(true)
    expect(aiRequestSchema.safeParse({ task: 'generate', words: ['Haus'] }).success).toBe(true)
    expect(
      aiRequestSchema.safeParse({
        task: 'generate',
        words: ['Haus', 'Baum'],
        contexts: ['Nur einer.'],
      }).success,
    ).toBe(false)
  })

  it('requires a Persian word in the request schema', () => {
    expect(
      aiRequestSchema.safeParse({ task: 'translate_from_persian', persian: 'زیبا' }).success,
    ).toBe(true)
    const empty = aiRequestSchema.safeParse({ task: 'translate_from_persian', persian: '  ' })
    expect(empty.success).toBe(false)
    const missing = aiRequestSchema.safeParse({ task: 'translate_from_persian' })
    expect(missing.success).toBe(false)
  })
})

describe('review prompt', () => {
  it('shows a full example that validates against the review schema', () => {
    expect(REVIEW_SYSTEM_PROMPT).toContain('FULL EXAMPLE')
    const exampleMarker = REVIEW_SYSTEM_PROMPT.indexOf('FULL EXAMPLE')
    const afterMarker = REVIEW_SYSTEM_PROMPT.slice(exampleMarker)
    const docStart = afterMarker.indexOf('{')
    const selfCheck = afterMarker.indexOf('SELF-CHECK BEFORE ANSWERING')
    const docEnd = afterMarker.slice(0, selfCheck).lastIndexOf('}')
    const parsed = JSON.parse(afterMarker.slice(docStart, docEnd + 1)) as unknown
    expect(aiReviewResponseSchema.safeParse(parsed).success).toBe(true)
  })

  it('builds a review task block naming the level and the source', () => {
    const withText = taskBlock('review_text', { text: 'Hallo Welt', targetLevel: 'A2' })
    expect(withText).toContain('A2')
    expect(withText).toContain('Hallo Welt')
    const withPhoto = taskBlock('review_text', { targetLevel: 'B1', hasImage: true })
    expect(withPhoto).toContain('photo')
  })
})

describe('speaking prompt', () => {
  it('shows a full example that validates against the speech schema', () => {
    const exampleMarker = SPEAK_SYSTEM_PROMPT.indexOf('FULL EXAMPLE')
    const afterMarker = SPEAK_SYSTEM_PROMPT.slice(exampleMarker)
    const docStart = afterMarker.indexOf('{')
    const selfCheck = afterMarker.indexOf('SELF-CHECK BEFORE ANSWERING')
    const docEnd = afterMarker.slice(0, selfCheck).lastIndexOf('}')
    const parsed = JSON.parse(afterMarker.slice(docStart, docEnd + 1)) as unknown
    expect(aiSpeechResponseSchema.safeParse(parsed).success).toBe(true)
  })

  it('builds a pronunciation task block with the target sentence', () => {
    const block = taskBlock('speak_review', {
      speechMode: 'pronunciation',
      speechTarget: 'Ich koche gern.',
      level: 'B1',
    })
    expect(block).toContain('B1')
    expect(block).toContain('Ich koche gern.')
    expect(block).toContain('TARGET SENTENCE')
    expect(systemPromptFor('speak_review')).toBe(SPEAK_SYSTEM_PROMPT)
  })

  it('builds a presentation task block with the provider and topic', () => {
    const block = taskBlock('speak_review', {
      speechMode: 'presentation',
      provider: 'osd',
      level: 'B2',
      theme: 'Umwelt',
    })
    expect(block).toContain('ÖSD')
    expect(block).toContain('Umwelt')
    expect(block).toContain('B2')
  })
})

describe('grammar prompt', () => {
  it('shows the same example and quiz counts that its rules require', () => {
    const exampleMarker = GRAMMAR_SYSTEM_PROMPT.indexOf('FULL EXAMPLE')
    const afterMarker = GRAMMAR_SYSTEM_PROMPT.slice(exampleMarker)
    const docStart = afterMarker.indexOf('{')
    const selfCheck = afterMarker.indexOf('SELF-CHECK BEFORE ANSWERING')
    const docEnd = afterMarker.slice(0, selfCheck).lastIndexOf('}')
    const parsed = JSON.parse(afterMarker.slice(docStart, docEnd + 1)) as {
      examples: unknown[]
      compare: unknown[]
      quiz: { kind: string }[]
    }
    expect(parsed.examples).toHaveLength(4)
    expect(parsed.compare).toHaveLength(1)
    expect(parsed.quiz).toHaveLength(5)
    expect(parsed.quiz.filter((question) => question.kind === 'single-choice')).toHaveLength(3)
    expect(parsed.quiz.filter((question) => question.kind === 'gap-fill')).toHaveLength(2)
    expect(GRAMMAR_SYSTEM_PROMPT).toContain('"compare" has 1 to 3 entries')
  })
})

describe('lemmaForm', () => {
  it('appends the infinitive rule for infinitive mode', () => {
    const block = taskBlock('generate', { words: ['gegangen'], lemmaForm: 'infinitive' })
    expect(block).toContain('WORDS: gegangen')
    expect(block).toContain(INFINITIVE_RULE)
    expect(block).toContain('infinitive')
  })

  it('honours the legacy verbsToInfinitive flag for old copied prompts', () => {
    const block = taskBlock('generate', { words: ['gegangen'], verbsToInfinitive: true })
    expect(block).toContain(INFINITIVE_RULE)
  })

  it('appends the base-form rule for base mode', () => {
    const block = taskBlock('generate', { words: ['Häuser'], lemmaForm: 'base' })
    expect(block).toContain(BASE_FORM_RULE)
    expect(block).not.toContain(INFINITIVE_RULE)
  })

  it('appends the strict rule for input mode', () => {
    const block = taskBlock('generate', { words: ['ging'], lemmaForm: 'input' })
    expect(block).toContain(STRICT_INPUT_RULE)
  })

  it('leaves the prompt untouched when no lemma form is set', () => {
    const plain = taskBlock('generate', { words: ['gegangen'] })
    expect(plain).not.toContain(INFINITIVE_RULE)
    expect(plain).not.toContain(BASE_FORM_RULE)
    expect(plain).not.toContain(STRICT_INPUT_RULE)
  })

  it('applies to single-word tasks too, not just lists', () => {
    const block = taskBlock('regenerate', {
      lemma: 'ging',
      type: 'verb',
      lemmaForm: 'infinitive',
    })
    expect(block).toContain('WORD: ging')
    expect(block).toContain(INFINITIVE_RULE)
  })
})

describe('formHints', () => {
  it('keeps the instant prompts byte-identical when the setting is off', () => {
    expect(systemPromptFor('persian_only')).toBe(PERSIAN_ONLY_SYSTEM_PROMPT)
    expect(systemPromptFor('persian_only', 'detailed', false)).toBe(PERSIAN_ONLY_SYSTEM_PROMPT)
    expect(systemPromptFor('persian_batch')).toBe(PERSIAN_BATCH_SYSTEM_PROMPT)
    expect(systemPromptFor('persian_batch', 'detailed', false)).toBe(PERSIAN_BATCH_SYSTEM_PROMPT)
    expect(PERSIAN_ONLY_SYSTEM_PROMPT).not.toContain('WORD FORM HINTS')
    expect(PERSIAN_BATCH_SYSTEM_PROMPT).not.toContain('WORD FORM HINTS')
  })

  it('adds base-form, separable-verb, fixed-preposition and phrase rules only when on', () => {
    const single = systemPromptFor('persian_only', 'detailed', true)
    expect(single).toBe(PERSIAN_ONLY_FORM_HINTS_SYSTEM_PROMPT)
    expect(single).toContain(INSTANT_FORM_HINTS_RULE)
    expect(single).toContain('"lemma": string|null')
    expect(single).toContain('"formNote": string|null')
    expect(single).toContain('anfangen')
    expect(single).toContain('sich freuen auf')
    expect(single).toContain('Set it whenever "lemma" differs from the selection')
    expect(single).toContain('SELECTION "fange"')

    const batch = systemPromptFor('persian_batch', 'detailed', true)
    expect(batch).toBe(PERSIAN_BATCH_FORM_HINTS_SYSTEM_PROMPT)
    expect(batch).toContain('CEFR lexicographer')
    expect(batch).toContain(INSTANT_FORM_HINTS_RULE)
    expect(batch).toContain('"lemma": string|null')
    expect(batch).toContain('"formNote": string|null')
  })

  it('applies to queue generate prompts without changing the off path', () => {
    const hinted = taskBlock('generate', {
      words: ['fange'],
      formHints: true,
      lemmaForm: 'input',
    })
    expect(hinted).toContain(BASE_FORM_RULE)
    expect(hinted).toContain(FORM_HINTS_RULE)
    expect(hinted).not.toContain(STRICT_INPUT_RULE)

    const plain = taskBlock('generate', { words: ['fange'], lemmaForm: 'input' })
    expect(taskBlock('generate', { words: ['fange'], formHints: false, lemmaForm: 'input' })).toBe(
      plain,
    )
    // Instant tasks own their prompt: the formHints flag must not append a
    // second rule block to the task text.
    expect(taskBlock('persian_only', { selection: 'fange', formHints: true })).toBe(
      taskBlock('persian_only', { selection: 'fange' }),
    )
    expect(fullPrompt('persian_only', { selection: 'fange', formHints: true })).toContain(
      INSTANT_FORM_HINTS_RULE,
    )
  })

  it('accepts formHints on AI requests for instant and queue work', () => {
    expect(
      aiRequestSchema.safeParse({
        task: 'persian_only',
        selection: 'fange',
        context: 'Ich fange morgen an',
        formHints: true,
      }).success,
    ).toBe(true)
    expect(aiRequestSchema.safeParse({ task: 'persian_only', formHints: 'yes' }).success).toBe(
      false,
    )
  })
})

describe('flexibleFields', () => {
  it('appends the flexibility rule when enabled', () => {
    const block = taskBlock('generate', { words: ['betrieblich'], flexibleFields: true })
    expect(block).toContain(FLEXIBILITY_RULE)
  })

  it('leaves the prompt untouched when disabled or absent', () => {
    expect(taskBlock('generate', { words: ['betrieblich'] })).not.toContain(FLEXIBILITY_RULE)
    expect(taskBlock('generate', { words: ['betrieblich'], flexibleFields: false })).not.toContain(
      FLEXIBILITY_RULE,
    )
  })
})

describe('German verbs in context', () => {
  it('carries the separable-verb and fixed-preposition rules in context batches', () => {
    const block = taskBlock('generate', {
      words: ['gebe'],
      contexts: ['Ich gebe nicht auf'],
    })
    expect(block).toContain('GERMAN VERB RULES')
    expect(block).toContain('aufgeben')
    expect(block).toContain('sich freuen auf')
    expect(block).toContain('sich freuen über')
    expect(block).toContain('es gibt')
  })

  it('keeps the verb rules in the detailed system prompt', () => {
    expect(SYSTEM_PROMPT).toContain(GERMAN_VERB_RULES)
    expect(SYSTEM_PROMPT).toContain('trennbare Verben')
  })

  it('does not add the context rules to a plain word list', () => {
    expect(taskBlock('generate', { words: ['gebe'] })).not.toContain('GERMAN VERB RULES')
  })

  it('explains preposition-specific meanings in selection entries', () => {
    const block = taskBlock('meaning_for_selection', {
      selection: 'gefreut',
      context: 'Ich habe mich auf den Urlaub gefreut',
    })
    expect(block).toContain('PREPOSITION RULE')
    expect(block).toContain('sich freuen auf')
    expect(block).toContain('sich freuen über')
  })
})
