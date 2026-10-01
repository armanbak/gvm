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
  /** Injected in tests so the network is never touched. */
  fetchImpl?: typeof fetch
}

/** Comma-separated secret → one uniformly random key. Never logged or echoed. */
export function pickKey(secret: string | undefined): string | null {
  const keys = (secret ?? '')
    .split(',')
    .map((key) => key.trim())
    .filter(Boolean)
  if (keys.length === 0) return null
  return keys[Math.floor(Math.random() * keys.length)] ?? null
}

/** Sends one task to Gemini and returns either a validated answer or a message. */
export async function runGemini(options: GeminiOptions): Promise<GeminiResult> {
  // One key per request, one attempt, no retries and no key switching on failure.
  const key = pickKey(options.keys)
  if (!key) return { ok: false, error: mapGeminiError({ noKeys: true }) }

  const model = options.model ?? DEFAULT_MODEL_ID
  if (!isModelId(model)) {
    return { ok: false, error: { kind: 'client', status: 400, message: 'Unknown AI model.' } }
  }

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
