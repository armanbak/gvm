/** RTK errors carry an HTTP status, or the string `FETCH_ERROR` when offline. */
export function statusOf(error: unknown): number | string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const { status } = error as { status?: unknown }
  return typeof status === 'number' || typeof status === 'string' ? status : undefined
}

export interface AiFailureDetails {
  message: string
  httpStatus?: number
  geminiStatus?: string
  detail?: string
  retryAfterSeconds?: number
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
      // Only return the rich shape when the server sent AI details or a message.
      if (
        typeof data['error'] === 'string' ||
        httpStatus !== undefined ||
        geminiStatus !== undefined ||
        detail !== undefined
      ) {
        return { message, httpStatus, geminiStatus, detail, retryAfterSeconds }
      }
    }
  }
  return { message: messageFor(error, fallback) }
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
