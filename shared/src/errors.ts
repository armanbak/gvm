/**
 * Maps Gemini/network failures onto the exact user-facing messages required by
 * the spec. Pure so it can be unit tested without touching the network; the
 * worker calls it before returning an error envelope to the browser.
 */

export type AiErrorKind =
  'server' | 'quota' | 'client' | 'timeout' | 'network' | 'malformed' | 'rate_limited' | 'no_keys'

export interface AiErrorInfo {
  kind: AiErrorKind
  message: string
  status?: number
  /** Upstream HTTP status from Google (mirrors `status` when present). */
  httpStatus?: number
  /** Google's `error.status` string, e.g. RESOURCE_EXHAUSTED. Mapped, not HTTP alone. */
  geminiStatus?: string
  /** Google's `error.message`, cut to 300 chars. Never keys, headers or prompt text. */
  detail?: string
  retryAfterSeconds?: number
}

export interface GeminiFailureInput {
  status?: number
  bodyText?: string
  timedOut?: boolean
  malformed?: boolean
  rateLimited?: boolean
  noKeys?: boolean
  networkError?: boolean
}

const QUOTA_RE = /quota|rate.?limit|resource_exhausted|exhausted|too many requests/i

const MAX_DETAIL_CHARS = 300

interface ParsedGoogleError {
  geminiStatus?: string
  googleMessage?: string
  retryAfterSeconds?: number
}

/** Pulls error.status / error.message / RetryInfo.retryDelay out of Google's JSON. */
export function parseGoogleError(bodyText: string): ParsedGoogleError {
  let parsed: unknown = null
  try {
    parsed = JSON.parse(bodyText) as unknown
  } catch {
    return {}
  }
  if (typeof parsed !== 'object' || parsed === null) return {}
  const error = (parsed as { error?: unknown }).error
  if (typeof error !== 'object' || error === null) return {}
  const record = error as Record<string, unknown>

  const out: ParsedGoogleError = {}
  if (typeof record['status'] === 'string' && record['status'].length > 0) {
    out.geminiStatus = record['status'] as string
  }
  if (typeof record['message'] === 'string' && (record['message'] as string).trim().length > 0) {
    const trimmed = (record['message'] as string).trim()
    out.googleMessage =
      trimmed.length > MAX_DETAIL_CHARS ? trimmed.slice(0, MAX_DETAIL_CHARS) : trimmed
  }
  const details = record['details']
  if (Array.isArray(details)) {
    for (const entry of details) {
      if (typeof entry !== 'object' || entry === null) continue
      const type = (entry as Record<string, unknown>)['@type']
      const delay = (entry as Record<string, unknown>)['retryDelay']
      if (
        typeof type === 'string' &&
        type.includes('RetryInfo') &&
        typeof delay === 'string'
      ) {
        const match = delay.match(/([\d.]+)\s*s/i)
        if (match?.[1]) {
          const seconds = Math.ceil(Number.parseFloat(match[1]))
          if (Number.isFinite(seconds) && seconds >= 0) out.retryAfterSeconds = seconds
        }
        break
      }
    }
  }
  return out
}

/** Turns a raw failure into a kind + message pair the UI can render directly. */
export function mapGeminiError(input: GeminiFailureInput): AiErrorInfo {
  if (input.noKeys) {
    return { kind: 'no_keys', message: 'No Gemini API keys are configured on the server.' }
  }
  if (input.rateLimited) {
    return {
      kind: 'rate_limited',
      message: 'Too many AI requests in a row. Please wait a moment and try again.',
    }
  }
  if (input.timedOut) {
    return { kind: 'timeout', message: 'Request timed out.' }
  }
  if (input.malformed) {
    return { kind: 'malformed', message: 'The AI answer was malformed' }
  }
  const status = input.status
  const parsed = input.bodyText ? parseGoogleError(input.bodyText) : {}
  const geminiStatus = parsed.geminiStatus
  const detail = parsed.googleMessage
  const retryAfterSeconds = parsed.retryAfterSeconds

  // Quota is decided by Google's status first; HTTP 429 or quota wording is the fallback.
  if (
    geminiStatus === 'RESOURCE_EXHAUSTED' ||
    status === 429 ||
    (status !== undefined &&
      status >= 400 &&
      status < 500 &&
      QUOTA_RE.test(input.bodyText ?? ''))
  ) {
    const base = 'Usage limit reached for this key/model (requests per minute or day).'
    const message =
      retryAfterSeconds !== undefined
        ? `${base} Try again in ${retryAfterSeconds} seconds.`
        : base
    const httpStatus = status ?? 429
    return {
      kind: 'quota',
      status: httpStatus,
      httpStatus,
      geminiStatus: geminiStatus ?? 'RESOURCE_EXHAUSTED',
      message,
      detail,
      retryAfterSeconds,
    }
  }
  if (
    geminiStatus === 'UNAVAILABLE' ||
    geminiStatus === 'INTERNAL' ||
    geminiStatus === 'DEADLINE_EXCEEDED' ||
    (status !== undefined && status >= 500)
  ) {
    return {
      kind: 'server',
      status,
      httpStatus: status,
      geminiStatus,
      detail,
      message: 'Gemini is having a problem on its side. Please try again in a moment.',
    }
  }
  if (geminiStatus === 'FAILED_PRECONDITION') {
    return {
      kind: 'client',
      status,
      httpStatus: status,
      geminiStatus,
      detail,
      message:
        detail ??
        'This project is not enabled for Gemini (billing or region may not be enabled).',
    }
  }
  if (geminiStatus === 'INVALID_ARGUMENT') {
    return {
      kind: 'client',
      status,
      httpStatus: status,
      geminiStatus,
      detail,
      message: detail ? `The request was invalid. ${detail}` : 'The request was invalid.',
    }
  }
  if (geminiStatus === 'PERMISSION_DENIED' || geminiStatus === 'UNAUTHENTICATED') {
    return {
      kind: 'client',
      status,
      httpStatus: status,
      geminiStatus,
      detail,
      message: 'This API key is not valid or not allowed.',
    }
  }
  if (status !== undefined && status >= 400 && status < 500) {
    return {
      kind: 'client',
      status,
      httpStatus: status,
      geminiStatus,
      detail,
      message: `Gemini rejected the request (error ${status}).`,
    }
  }
  if (input.networkError) {
    return {
      kind: 'network',
      message: 'Could not reach Gemini. Check your connection and try again.',
    }
  }
  return { kind: 'client', message: 'Something went wrong while talking to Gemini.' }
}
