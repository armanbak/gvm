import {
  aiResponseSchema,
  DEFAULT_MODEL_ID,
  geminiResponseSchema,
  isModelId,
  mapGeminiError,
  SYSTEM_PROMPT,
  taskBlock,
  type AiErrorInfo,
  type AiResponse,
  type AiTask,
  type TaskParams,
} from '@wortschatz/shared'

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models'
/** One attempt, no retries: a hung call must free the isolate, not stall it. */
const TIMEOUT_MS = 45_000

export type GeminiResult = { ok: true; data: AiResponse } | { ok: false; error: AiErrorInfo }

export interface GeminiOptions {
  keys?: string
  model?: string
  task: AiTask
  params: TaskParams
  /**
   * Bulk `generate` coordination: the word-batch index within one import run.
   * Mapped onto a key slot (`(keyIndex + keyOffset) % keyCount`) so every
   * batch uses a separate key in fixed round-robin order. Absent = legacy
   * random pick.
   */
  keyIndex?: number
  /** Random per-run start offset from the browser; spreads small runs across keys. */
  keyOffset?: number
  /** Injected in tests so the network is never touched. */
  fetchImpl?: typeof fetch
}

/** Comma-separated secret → trimmed key list. Never logged or echoed. */
export function splitKeys(secret: string | undefined): string[] {
  return (secret ?? '')
    .split(',')
    .map((key) => key.trim())
    .filter(Boolean)
}

/** Deterministic slot for bulk batches: `slot % keys.length`, cycling when outnumbered. */
export function pickKeyForSlot(secret: string | undefined, slot: number): string | null {
  const keys = splitKeys(secret)
  if (keys.length === 0) return null
  const index = ((Math.trunc(slot) % keys.length) + keys.length) % keys.length
  return keys[index] ?? null
}

/** Comma-separated secret → one uniformly random key. Never logged or echoed. */
export function pickKey(secret: string | undefined): string | null {
  const keys = splitKeys(secret)
  if (keys.length === 0) return null
  return keys[Math.floor(Math.random() * keys.length)] ?? null
}

/** Sends one task to Gemini and returns either a validated answer or a message. */
export async function runGemini(options: GeminiOptions): Promise<GeminiResult> {
  const keys = splitKeys(options.keys)
  if (keys.length === 0) return { ok: false, error: mapGeminiError({ noKeys: true }) }

  const model = options.model ?? DEFAULT_MODEL_ID
  if (!isModelId(model)) {
    return { ok: false, error: { kind: 'client', status: 400, message: 'Unknown AI model.' } }
  }

  // Batched bulk generate pins each batch to its own slot (fixed round-robin,
  // cycling via modulo, starting from the run's random offset).
  // Everything else keeps the random pick.
  // One pinned key, one attempt, no silent failover: a quota/auth failure is
  // surfaced so the user explicitly retries — never retried behind their back.
  const batched =
    typeof options.keyIndex === 'number' && Number.isInteger(options.keyIndex) && options.keyIndex >= 0
  const offset =
    typeof options.keyOffset === 'number' && Number.isInteger(options.keyOffset) && options.keyOffset >= 0
      ? options.keyOffset
      : 0
  const key = batched
    ? (keys[(((options.keyIndex as number) + offset) % keys.length + keys.length) % keys.length] ??
      null)
    : pickKey(options.keys)
  if (!key) return { ok: false, error: mapGeminiError({ noKeys: true }) }

  return attemptGemini(key, options, model)
}

/** One key, one attempt: a hung call must free the isolate, not stall it. */
async function attemptGemini(
  key: string,
  options: GeminiOptions,
  model: string,
): Promise<GeminiResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  const fetchImpl = options.fetchImpl ?? fetch

  let response: Response
  try {
    response = await fetchImpl(`${ENDPOINT}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: taskBlock(options.task, options.params) }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: geminiResponseSchema(),
        },
      }),
      signal: controller.signal,
    })
  } catch (error) {
    clearTimeout(timer)
    const timedOut = error instanceof DOMException && error.name === 'AbortError'
    return {
      ok: false,
      error: mapGeminiError(timedOut ? { timedOut: true } : { networkError: true }),
    }
  }
  clearTimeout(timer)

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '')
    return { ok: false, error: mapGeminiError({ status: response.status, bodyText }) }
  }

  const body = (await response.json().catch(() => null)) as GeminiEnvelope | null
  const text = body ? extractText(body) : null
  if (text === null) return { ok: false, error: mapGeminiError({ malformed: true }) }

  const parsed = aiResponseSchema.safeParse(safeJson(text))
  if (!parsed.success) return { ok: false, error: mapGeminiError({ malformed: true }) }
  return { ok: true, data: parsed.data }
}

interface GeminiEnvelope {
  candidates?: { content?: { parts?: { text?: string }[] } }[]
}

function extractText(body: GeminiEnvelope): string | null {
  const parts = body.candidates?.[0]?.content?.parts ?? []
  const text = parts.map((part) => part.text ?? '').join('')
  return text.trim().length > 0 ? text : null
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}
