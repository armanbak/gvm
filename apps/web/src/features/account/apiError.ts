/** RTK errors carry an HTTP status, or the string `FETCH_ERROR` when offline. */
export function statusOf(error: unknown): number | string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const { status } = error as { status?: unknown }
  return typeof status === 'number' || typeof status === 'string' ? status : undefined
}

export interface AiFailureDetails {
  message: string
  code?: string
  httpStatus?: number
  geminiStatus?: string
  detail?: string
  retryAfterSeconds?: number
  /** Key slot(s) the batch used — numbers only, for disclosed failover. */
  slot?: { index: number; count: number; tried: number[] }
}

/** Worker AI failures arrive as { error, code, httpStatus, geminiStatus, detail }. */
export function detailsFor(error: unknown, fallback: string): AiFailureDetails {
  if (typeof error === 'object' && error !== null) {
    const data = (error as { data?: Record<string, unknown> }).data
    if (data && typeof data === 'object') {
      const message = typeof data['error'] === 'string' && data['error'].length > 0
        ? (data['error'] as string)
        : fallback
      const httpStatus = typeof data['httpStatus'] === 'number'
        ? (data['httpStatus'] as number)
        : typeof statusOf(error) === 'number'
          ? (statusOf(error) as number)
          : undefined
      const geminiStatus = typeof data['geminiStatus'] === 'string'
        ? (data['geminiStatus'] as string)
        : undefined
      const detail = typeof data['detail'] === 'string' ? (data['detail'] as string) : undefined
      const retryAfterSeconds = typeof data['retryAfterSeconds'] === 'number'
        ? (data['retryAfterSeconds'] as number)
        : undefined
      const code = typeof data['code'] === 'string' ? (data['code'] as string) : undefined
      const slotRaw = data['slot']
      const slot =
        typeof slotRaw === 'object' && slotRaw !== null ? (slotRaw as AiFailureDetails['slot']) : undefined
      // Only return the rich shape when the server sent AI details or a message.
      if (
        typeof data['error'] === 'string' ||
        code !== undefined ||
        httpStatus !== undefined ||
        geminiStatus !== undefined ||
        detail !== undefined ||
        retryAfterSeconds !== undefined ||
        slot !== undefined
      ) {
        return { message, code, httpStatus, geminiStatus, detail, retryAfterSeconds, slot }
      }
    }
  }
  return { message: messageFor(error, fallback) }
}

/**
 * Human-readable key slot disclosure: numbers only, never key material. Shared
 * by Add with AI, the instant bubble and the queue so every surface names the
 * same slot the worker named.
 */
export function slotText(slot: AiFailureDetails['slot']): string | null {
  if (!slot) return null
  const tried = slot.tried.map((index) => index + 1)
  // The instant bubble uses exactly one key, so naming it once is enough; the
  // longer "tried keys" detail is only useful when a task actually walked more.
  const detail =
    tried.length <= 1
      ? ''
      : tried.length >= slot.count
        ? `all ${slot.count} keys tried`
        : `tried keys ${tried.join(', ')}`
  return `key ${slot.index + 1} of ${slot.count}${detail ? ` (${detail})` : ''}`
}

/** The server rejects unknown sections with 404 — file those words nowhere. */
export function isMissingSectionError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const data = (error as { data?: Record<string, unknown> }).data
  return (
    data?.['code'] === 'not_found' &&
    typeof data?.['error'] === 'string' &&
    (data['error'] as string).toLowerCase().includes('section')
  )
}

/** Server messages win; a few statuses have a fixed meaning in this flow. */
export function messageFor(error: unknown, fallback: string): string {
  if (typeof error === 'object' && error !== null) {
    const { data } = error as { data?: { error?: unknown } }
    if (typeof data?.error === 'string' && data.error.length > 0) return data.error
  }
  const status = statusOf(error)
  if (status === 409) return 'That name is already taken.'
  if (status === 401) return 'Sign in to continue.'
  if (status === 'FETCH_ERROR') return 'Could not reach the server.'
  return fallback
}
