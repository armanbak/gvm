import { Hono } from 'hono'
import { aiRequestSchema, mapGeminiError, type AiErrorInfo } from '@wortschatz/shared'
import { HttpError } from '../lib/http'
import { runGemini } from '../lib/gemini'
import { allowAiRequest } from '../lib/rateLimit'
import { readJson } from '../lib/parse'
import { requireUser } from '../middleware/guards'
import { getDb } from '../repositories/db'
import { getUserById } from '../repositories/users'
import type { AppEnv } from '../types'

/**
 * The only place the Gemini key is read. The browser sends a task; it never sees
 * a key, a raw model answer, or the upstream URL — only validated words.
 */
export const aiRoutes = new Hono<AppEnv>()

aiRoutes.post('/', requireUser, async (c) => {
  const input = await readJson(c.req.raw, aiRequestSchema)

  if (!allowAiRequest(c.req.header('cf-connecting-ip') ?? 'unknown')) {
    const limited = mapGeminiError({ rateLimited: true })
    logAiFailure(input.model ?? 'default', input.task, limited, input.batchIndex)
    throw aiError(limited)
  }

  const result = await runGemini({
    keys: c.env.GEMINI_API_KEYS,
    model: input.model,
    task: input.task,
    // Bulk generate batches pin each batch to its own key slot server-side
    // (fixed round-robin from the run's offset). Single-word tasks omit this
    // and stay random.
    keyIndex: input.batchIndex,
    keyOffset: input.keyOffset,
    params: {
      words: input.words,
      lemma: input.lemma,
      type: input.type,
      hint: input.hint,
      selection: input.selection,
      context: input.context,
      persian: input.persian,
      entries: input.entries,
      // The learner's own preference: conjugated verb forms come back as
      // infinitive entries. Read here so every AI surface honours it.
      verbsToInfinitive:
        (await getUserById(getDb(c.env), c.get('userId')!))?.settings.verbsToInfinitive ===
        true,
    },
  })

  if (!result.ok) {
    // One line per failure. Only model/task/status/message — never keys or prompt text.
    logAiFailure(input.model ?? 'default', input.task, result.error, input.batchIndex)
    throw aiError(result.error)
  }
  return c.json({ words: result.data.words }, 200, { 'Cache-Control': 'no-store' })
})

/** Single server log line per AI failure; no keys, headers or prompt text. */
function logAiFailure(model: string, task: string, error: AiErrorInfo, batchIndex?: number): void {
  console.error(
    `[ai] failure model=${model} task=${task} batch=${batchIndex ?? '-'} httpStatus=${error.httpStatus ?? error.status ?? '-'} geminiStatus=${error.geminiStatus ?? '-'} message=${error.message}`,
  )
}

/** Upstream status when Gemini gave one, else the closest gateway status. */
function aiError(info: AiErrorInfo): HttpError {
  const status = info.status ?? (info.kind === 'rate_limited' || info.kind === 'quota' ? 429 : 502)
  return new HttpError(status, info.kind, info.message, undefined, {
    httpStatus: info.httpStatus ?? info.status,
    geminiStatus: info.geminiStatus,
    detail: info.detail,
    retryAfterSeconds: info.retryAfterSeconds,
  })
}
