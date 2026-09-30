import type { MiddlewareHandler } from 'hono'

/**
 * Strict response headers for every request the Worker answers, static or API.
 * The CSP is `self` only (plus font files from self) because the SPA never
 * inlines scripts or loads third-party code.
 */
const HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'X-Frame-Options': 'DENY',
}

/** Applies the strict header set to an already-built response. */
export function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(HEADERS)) headers.set(key, value)
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

export const securityHeaders: MiddlewareHandler = async (c, next) => {
  await next()
  c.res = withSecurityHeaders(c.res)
}
