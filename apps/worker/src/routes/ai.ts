import { Hono } from 'hono'
import { aiRequestSchema, mapGeminiError, type AiErrorInfo } from '@wortschatz/shared'
import { HttpError } from '../lib/http'
import { PERSIAN_ONLY_MODEL, runGemini } from '../lib/gemini'
import { allowAiRequest } from '../lib/rateLimit'
import { parseJsonText } from '../lib/parse'
import { requireUser } from '../middleware/guards'
import { getDb } from '../repositories/db'
import { getUserById } from '../repositories/users'
import type { AppEnv } from '../types'

/**
 * Review requests carry a downscaled photo as base64: cap the whole body well
 * below the platform limit before parsing it, like the import route does.
 */
const MAX_AI_REQUEST_BYTES = 3_000_000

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
      'That photo or text is too large. Try a smaller photo or a shorter text.',
    )
  }
  const input = parseJsonText(rawText, aiRequestSchema)

  const limit = allowAiRequest(c.req.header('cf-connecting-ip') ?? 'unknown')
  if (!limit.allowed) {
    const limited = {
      ...mapGeminiError({ rateLimited: true }),
      retryAfterSeconds: limit.retryAfterSeconds,
    }
    logAiFailure(input.model ?? 'default', input.task, limited, input.batchIndex)
    throw aiError(limited)
  }

  // The learner's own AI preferences, read once so every surface honours
  // them: how lemmas should be shaped, and whether empty optional fields
  // (e.g. a missing superlative) are accepted instead of rejected. The instant
  // bubble is deliberately excluded: it ignores those full-entry settings and
  // skips the D1 round-trip on the latency-critical path.
  const isPersianOnly = input.task === 'persian_only'
  const userSettings = isPersianOnly
    ? undefined
    : (await getUserById(getDb(c.env), c.get('userId')!))?.settings
  const result = await runGemini({
    keys: c.env.GEMINI_API_KEYS,
    model: input.model,
    task: input.task,
    // Bulk generate batches pin each batch to its own key slot server-side
    // (fixed round-robin from the run's offset). Single-word tasks omit this
    // and start from a random slot, with quota/auth failover across keys.
    keyIndex: input.batchIndex,
    keyOffset: input.keyOffset,
    params: {
      words: input.words,
      contexts: input.contexts,
      lemma: input.lemma,
      type: input.type,
      hint: input.hint,
      selection: input.selection,
      context: input.context,
      persian: input.persian,
      entries: input.entries,
      text: input.text,
      image: input.image,
      targetLevel: input.targetLevel,
      grammar: input.grammar,
      hasImage: input.image !== undefined,
      lemmaForm: userSettings?.lemmaForm ?? 'input',
      flexibleFields: userSettings?.flexibleFields !== false,
      temperature: userSettings?.temperature ?? 0.2,
      thinkingLevel: userSettings?.thinkingLevel ?? 'medium',
      promptVersion: userSettings?.promptVersion ?? 'detailed',
      examplesPerMeaning: userSettings?.examplesPerMeaning ?? 3,
      exampleLength: userSettings?.exampleLength ?? 'medium',
      explanationSentences: userSettings?.explanationSentences ?? 2,
    },
  })

  if (!result.ok) {
    // One line per failure. Only model/task/status/message — never keys or prompt text.
    const model = isPersianOnly ? PERSIAN_ONLY_MODEL : (input.model ?? 'default')
    logAiFailure(model, input.task, result.error, input.batchIndex)
    throw aiError(result.error, result.slot)
  }
  // Review, grammar and Persian-only answers carry their own payload, not a
  // word list — same envelope shape, different payload key. `'words' in data`
  // narrows the GeminiResult union.
  if (!('words' in result.data)) {
    if ('quiz' in result.data) {
      return c.json(
        { grammar: result.data, invalid: result.invalid, slot: result.slot },
        200,
        { 'Cache-Control': 'no-store' },
      )
    }
    if ('persian' in result.data) {
      return c.json(
        { persian: result.data.persian, persianNote: result.data.persianNote ?? null, invalid: result.invalid, slot: result.slot },
        200,
        { 'Cache-Control': 'no-store' },
      )
    }
    return c.json(
      { review: result.data, invalid: result.invalid, slot: result.slot },
      200,
      { 'Cache-Control': 'no-store' },
    )
  }
  return c.json(
    { words: result.data.words, invalid: result.invalid, slot: result.slot },
    200,
    { 'Cache-Control': 'no-store' },
  )
})

/** Single server log line per AI failure; no keys, headers or prompt text. */
function logAiFailure(model: string, task: string, error: AiErrorInfo, batchIndex?: number): void {
  console.error(
    `[ai] failure model=${model} task=${task} batch=${batchIndex ?? '-'} httpStatus=${error.httpStatus ?? error.status ?? '-'} geminiStatus=${error.geminiStatus ?? '-'} message=${error.message}`,
  )
}

/** Upstream status when Gemini gave one, else the closest gateway status. */
function aiError(info: AiErrorInfo, slot?: { index: number; count: number; tried: number[] }): HttpError {
  const status = info.status ?? (info.kind === 'rate_limited' || info.kind === 'quota' ? 429 : 502)
  return new HttpError(status, info.kind, info.message, undefined, {
    httpStatus: info.httpStatus ?? info.status,
    geminiStatus: info.geminiStatus,
    detail: info.detail,
    retryAfterSeconds: info.retryAfterSeconds,
    ...(slot ? { slot } : {}),
  })
}
