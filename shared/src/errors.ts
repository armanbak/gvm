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
  if (status !== undefined && status >= 500) {
    return {
      kind: 'server',
      status,
      message: `Gemini is having a problem on its side (error ${status}). Please try again in a moment.`,
    }
  }
  if (
    status === 429 ||
    (status !== undefined && status >= 400 && status < 500 && QUOTA_RE.test(input.bodyText ?? ''))
  ) {
    return {
      kind: 'quota',
      status,
      message: 'This key hit its usage limit. Try again later or pick another model.',
    }
  }
  if (status !== undefined && status >= 400 && status < 500) {
    return { kind: 'client', status, message: `Gemini rejected the request (error ${status}).` }
  }
  if (input.networkError) {
    return {
      kind: 'network',
      message: 'Could not reach Gemini. Check your connection and try again.',
    }
  }
  return { kind: 'client', message: 'Something went wrong while talking to Gemini.' }
}
