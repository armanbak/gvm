/** RTK errors carry an HTTP status, or the string `FETCH_ERROR` when offline. */
export function statusOf(error: unknown): number | string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const { status } = error as { status?: unknown }
  return typeof status === 'number' || typeof status === 'string' ? status : undefined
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
