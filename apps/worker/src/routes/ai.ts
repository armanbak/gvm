import { Hono } from 'hono'
import { aiRequestSchema, mapGeminiError, type AiErrorInfo } from '@wortschatz/shared'
import { HttpError } from '../lib/http'
import { runGemini } from '../lib/gemini'
import { allowAiRequest } from '../lib/rateLimit'
import { readJson } from '../lib/parse'
import { requireUser } from '../middleware/guards'
import type { AppEnv } from '../types'

/**
 * The only place the Gemini key is read. The browser sends a task; it never sees
 * a key, a raw model answer, or the upstream URL — only validated words.
 */
export const aiRoutes = new Hono<AppEnv>()

aiRoutes.post('/', requireUser, async (c) => {
  const input = await readJson(c.req.raw, aiRequestSchema)

  if (!allowAiRequest(c.req.header('cf-connecting-ip') ?? 'unknown')) {
    throw aiError(mapGeminiError({ rateLimited: true }))
  }

  const result = await runGemini({
    keys: c.env.GEMINI_API_KEYS,
    model: input.model,
    task: input.task,
    params: {
      words: input.words,
      lemma: input.lemma,
      type: input.type,
      hint: input.hint,
      selection: input.selection,
      context: input.context,
      entries: input.entries,
    },
  })

  if (!result.ok) throw aiError(result.error)
  return c.json({ words: result.data.words }, 200, { 'Cache-Control': 'no-store' })
})

/** Upstream status when Gemini gave one, else the closest gateway status. */
function aiError(info: AiErrorInfo): HttpError {
  const status = info.status ?? (info.kind === 'rate_limited' || info.kind === 'quota' ? 429 : 502)
  return new HttpError(status, info.kind, info.message)
}
