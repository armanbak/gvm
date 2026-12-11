import type { MiddlewareHandler } from 'hono'

/**
 * Strict response headers for every request the Worker answers, static or API.
 * The CSP is `self` only (plus font files from self) because the SPA never
 * inlines scripts — except the Watch tab, which lazy-loads YouTube's player
 * (script + nocookie frames) only after the reader taps a video, and the Read
 * shelf, whose cover images come from gutenberg.org. `media-src` allows
 * `blob:` because local video files and speaking-practice recordings play
 * from object URLs; without it they fall back to `default-src` and are
 * blocked in production (Vite dev sends no CSP, so the breakage was
 * prod-only).
 *
 * Referrer-Policy must stay `strict-origin-when-cross-origin`: YouTube's
 * embed requires a Referer for client identification and shows
 * "Error 153: Video player configuration error" when the header is
 * `same-origin` or `no-referrer` (it strips the cross-origin Referer).
 *
 * The microphone must stay `(self)`: an empty allowlist would disable
 * getUserMedia for the app's own review page, and a browser-level site
 * permission cannot override the response header.
 */
const HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' https://www.youtube.com https://s.ytimg.com; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: https://i.ytimg.com https://i9.ytimg.com https://yt3.googleusercontent.com https://yt3.ggpht.com https://www.gutenberg.org; media-src 'self' blob:; connect-src 'self' https://www.youtube-nocookie.com https://www.youtube.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-src https://www.youtube-nocookie.com https://www.youtube.com; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(self), geolocation=(), interest-cohort=()',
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
