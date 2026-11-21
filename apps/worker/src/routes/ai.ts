import { Hono } from 'hono'
import {
  aiRequestSchema,
  mapGeminiError,
  type AiErrorInfo,
  type AiRequest,
} from '@wortschatz/shared'
import { cachedAiRequest } from '../lib/aiCache'
import { HttpError } from '../lib/http'
import { PERSIAN_ONLY_MODEL, runGemini, type GeminiResult } from '../lib/gemini'
import { allowAiRequest, allowPrefetchRequest } from '../lib/rateLimit'
import { parseJsonText } from '../lib/parse'
import { requireUser } from '../middleware/guards'
import { getDb } from '../repositories/db'
import { getUserById } from '../repositories/users'
import type { AppEnv } from '../types'

/**
 * Review requests carry a downscaled photo as base64; spoken practice carries
 * a compressed recording. Cap the whole body well below the platform limit
 * before parsing it, like the import route does.
 */
const MAX_AI_REQUEST_BYTES = 4_500_000

/**
 * The only place the Gemini key is read. The browser sends a task; it never sees
 * a key, a raw model answer, or the upstream URL — only validated words.
 */
export const aiRoutes = new Hono<AppEnv>()

aiRoutes.post('/', requireUser, async (c) => {
  let rawText: string
  try {
    rawText = await c.req.raw.text()
  } catch {
    throw new HttpError(400, 'bad_request', 'The request body must be valid JSON.')
  }
  if (rawText.length > MAX_AI_REQUEST_BYTES) {
    throw new HttpError(
      413,
      'too_large',
      'That photo, text or recording is too large. Try a smaller photo, a shorter text or a shorter recording.',
    )
  }
  const input = parseJsonText(rawText, aiRequestSchema)

  const isPersianOnly = input.task === 'persian_only'
  const isPersianBatch = input.task === 'persian_batch'
  const isInstantPersian = isPersianOnly || isPersianBatch
  // Prefetch has its own bucket: background warming must never eat the taps
  // the reader is waiting on.
  const limit = isPersianBatch
    ? allowPrefetchRequest(c.req.header('cf-connecting-ip') ?? 'unknown')
    : allowAiRequest(c.req.header('cf-connecting-ip') ?? 'unknown')
  if (!limit.allowed) {
    const limited = {
      ...mapGeminiError({ rateLimited: true }),
      retryAfterSeconds: limit.retryAfterSeconds,
    }
    logAiFailure(instantModel(input), input.task, limited, input.batchIndex)
    throw aiError(limited)
  }

  // The learner's own AI preferences, read once so every surface honours
  // them: how lemmas should be shaped, and whether empty optional fields
  // (e.g. a missing superlative) are accepted instead of rejected. The instant
  // paths are deliberately excluded: they ignore those full-entry settings and
  // skip the D1 round-trip on their latency-critical path.
  const userSettings = isInstantPersian
    ? undefined
    : (await getUserById(getDb(c.env), c.get('userId')!))?.settings
  const startedAt = Date.now()
  const run = () =>
    runGemini({
      keys: c.env.GEMINI_API_KEYS,
      model: input.model,
      task: input.task,
      // Bulk generate batches pin each batch to its own key slot server-side
      // (fixed round-robin from the run's offset). Single-word tasks omit this
      // and start from a random slot, with quota/auth failover across keys.
      // Prefetch sends a rotating batch index so it spreads across keys too.
      keyIndex: input.batchIndex,
      keyOffset: input.keyOffset,
      params: {
        words: input.words,
        contexts: input.contexts,
        cues: input.cues,
        lemma: input.lemma,
        type: input.type,
        hint: input.hint,
        selection: input.selection,
        context: input.context,
        cue: input.cue,
        persian: input.persian,
        entries: input.entries,
        text: input.text,
        image: input.image,
        audio: input.audio,
        speechMode: input.speechMode,
        speechTarget: input.speechTarget,
        hasAudio: input.audio !== undefined,
        targetLevel: input.targetLevel,
        grammar: input.grammar,
        provider: input.examProvider,
        level: input.readingLevel ?? input.examLevel,
        theme: input.examTheme ?? input.readingTopic ?? input.writingTopic ?? input.speakingTopic,
        module: input.examModule,
        questionCount: input.questionCount,
        marking: input.marking,
        markingColor: input.markingColor,
        hasImage: input.image !== undefined,
        lemmaForm: userSettings?.lemmaForm ?? 'input',
        // Word-form hints are opt-in per request: the queue and instant paths
        // send them from the player setting, while Add with AI keeps its own
        // long-standing lemma-form behaviour.
        formHints: input.formHints === true,
        flexibleFields: userSettings?.flexibleFields !== false,
        temperature: userSettings?.temperature ?? 0.2,
        thinkingLevel: userSettings?.thinkingLevel ?? 'medium',
        promptVersion: userSettings?.promptVersion ?? 'detailed',
        examplesPerMeaning: userSettings?.examplesPerMeaning ?? 3,
        exampleLength: userSettings?.exampleLength ?? 'medium',
        explanationSentences: userSettings?.explanationSentences ?? 2,
      },
    })
  // Hover and tap often ask for the same bubble; share the in-flight Gemini
  // call and briefly cache a successful answer. The browser cache still owns
  // long-term persistence.
  const cacheKey = instantPersianCacheKey(input)
  const result = cacheKey
    ? await cachedAiRequest(
        cacheKey,
        run,
        (value) =>
          value.ok &&
          // A fallback model answered this tap: keep the answer for the user,
          // but never serve it later under the model they actually chose.
          value.model === (input.model ?? PERSIAN_ONLY_MODEL) &&
          hasPersianAnswer(value),
      )
    : await run()
  // Lets the client's DevTools show whether the wait was Gemini or our route.
  c.header('Server-Timing', `gemini;dur=${Date.now() - startedAt}`)

  if (!result.ok) {
    // One line per failure. Only model/task/status/message — never keys or prompt text.
    logAiFailure(instantModel(input), input.task, result.error, input.batchIndex)
    throw aiError(result.error, result.slot)
  }
  // Review, grammar and Persian answers carry their own payload, not a word
  // list — same envelope shape, different payload key. `'words' in data`
  // narrows the GeminiResult union.
  if (input.task === 'extract_words') {
    // Photo extraction also returns `words`, so it is dispatched by task
    // before the word-list check below.
    return c.json(
      { extraction: result.data, invalid: result.invalid, slot: result.slot },
      200,
      { 'Cache-Control': 'no-store' },
    )
  }
  if (input.task === 'reading_text') {
    // A reading passage also has `questions`, so it must be dispatched before
    // the exam question pack below.
    return c.json(
      { reading: result.data, invalid: result.invalid, slot: result.slot },
      200,
      { 'Cache-Control': 'no-store' },
    )
  }
  if (input.task === 'writing_prompt') {
    return c.json(
      { writing: result.data, invalid: result.invalid, slot: result.slot },
      200,
      { 'Cache-Control': 'no-store' },
    )
  }
  if (input.task === 'speaking_prompt') {
    return c.json(
      { speaking: result.data, invalid: result.invalid, slot: result.slot },
      200,
      { 'Cache-Control': 'no-store' },
    )
  }
  if (!('words' in result.data)) {
    if ('transcript' in result.data) {
      return c.json(
        { speech: result.data, invalid: result.invalid, slot: result.slot },
        200,
        { 'Cache-Control': 'no-store' },
      )
    }
    if ('quiz' in result.data) {
      return c.json({ grammar: result.data, invalid: result.invalid, slot: result.slot }, 200, {
        'Cache-Control': 'no-store',
      })
    }
    if ('summary' in result.data) {
      return c.json(
        { comparison: result.data, invalid: result.invalid, slot: result.slot },
        200,
        { 'Cache-Control': 'no-store' },
      )
    }
    if ('items' in result.data) {
      return c.json(
        { items: result.data.items, invalid: result.invalid, slot: result.slot },
        200,
        { 'Cache-Control': 'no-store' },
      )
    }
    if ('persian' in result.data) {
      return c.json(
        {
          persian: result.data.persian,
          persianNote: result.data.persianNote ?? null,
          lemma: result.data.lemma ?? null,
          formNote: result.data.formNote ?? null,
          invalid: result.invalid,
          slot: result.slot,
        },
        200,
        { 'Cache-Control': 'no-store' },
      )
    }
    if ('translation' in result.data) {
      return c.json(
        { translation: result.data, invalid: result.invalid, slot: result.slot },
        200,
        { 'Cache-Control': 'no-store' },
      )
    }
    if ('themes' in result.data) {
      return c.json(
        { guide: result.data, invalid: result.invalid, slot: result.slot },
        200,
        { 'Cache-Control': 'no-store' },
      )
    }
    if ('questions' in result.data) {
      return c.json(
        { pack: result.data, invalid: result.invalid, slot: result.slot },
        200,
        { 'Cache-Control': 'no-store' },
      )
    }
    if ('summary' in result.data) {
      return c.json(
        { comparison: result.data, invalid: result.invalid, slot: result.slot },
        200,
        { 'Cache-Control': 'no-store' },
      )
    }
    return c.json({ review: result.data, invalid: result.invalid, slot: result.slot }, 200, {
      'Cache-Control': 'no-store',
    })
  }
  return c.json({ words: result.data.words, invalid: result.invalid, slot: result.slot }, 200, {
    'Cache-Control': 'no-store',
  })
})

/** The model logged for a failure; instant paths default to the lite model. */
function instantModel(input: AiRequest): string {
  return input.task === 'persian_only' || input.task === 'persian_batch'
    ? (input.model ?? PERSIAN_ONLY_MODEL)
    : (input.model ?? 'default')
}

/** Stable cache key for the two instant Persian tasks. */
function instantPersianCacheKey(input: AiRequest): string | null {
  const normalize = (value: string): string => value.trim().toLocaleLowerCase('de')
  // Two models can answer the same line differently, so the choice is cached
  // separately instead of serving a lite answer under a stronger model.
  const model = input.model ?? PERSIAN_ONLY_MODEL
  // Form hints change the answer shape (base form and form note), so they are
  // part of the cache identity just like the model.
  const hints = input.formHints === true ? '|hints' : ''
  if (input.task === 'persian_only') {
    return `persian|${model}${hints}|${normalize(input.selection ?? '')}|${normalize(input.context ?? '')}|${normalize(input.cue ?? '')}`
  }
  if (input.task === 'persian_batch') {
    const words = (input.words ?? []).map(normalize)
    const contexts = (input.contexts ?? []).map(normalize)
    const cues = (input.cues ?? []).map(normalize)
    return `batch|${model}${hints}|${JSON.stringify({ words, contexts, cues })}`
  }
  return null
}

/** A cached answer is only useful when it actually contains Persian text. */
function hasPersianAnswer(result: GeminiResult & { ok: true }): boolean {
  if ('summary' in result.data) return false
  if ('items' in result.data) return result.data.items.some((item) => item.persian !== null)
  if ('persian' in result.data) return result.data.persian !== null
  return false
}

/** Single server log line per AI failure; no keys, headers or prompt text. */
function logAiFailure(model: string, task: string, error: AiErrorInfo, batchIndex?: number): void {
  console.error(
    `[ai] failure model=${model} task=${task} batch=${batchIndex ?? '-'} httpStatus=${error.httpStatus ?? error.status ?? '-'} geminiStatus=${error.geminiStatus ?? '-'} message=${error.message}`,
  )
}

/** Upstream status when Gemini gave one, else the closest gateway status. */
function aiError(
  info: AiErrorInfo,
  slot?: { index: number; count: number; tried: number[] },
): HttpError {
  const status = info.status ?? (info.kind === 'rate_limited' || info.kind === 'quota' ? 429 : 502)
  return new HttpError(status, info.kind, info.message, undefined, {
    httpStatus: info.httpStatus ?? info.status,
    geminiStatus: info.geminiStatus,
    detail: info.detail,
    retryAfterSeconds: info.retryAfterSeconds,
    ...(slot ? { slot } : {}),
  })
}
