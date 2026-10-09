import { Hono } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { securityHeaders } from './middleware/security'
import { HttpError } from './lib/http'
import { api } from './routes'
import type { AppEnv } from './types'

/**
 * Wortschatz Worker: one deployable unit serving the JSON API under `/api/*` and
 * the built SPA through the Workers assets binding.
 */
const app = new Hono<AppEnv>()

app.use('*', securityHeaders)
app.route('/api', api)

// Every other path is a client route: serve the SPA shell (or a real asset).
app.notFound(async (c) => {
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: 'Not found' }, 404)
  }
  if (!c.env.ASSETS) return c.json({ error: 'Not found' }, 404)
  return c.env.ASSETS.fetch(c.req.raw)
})

app.onError((error, c) => {
  if (error instanceof HttpError) {
    return c.json(
      {
        error: error.message,
        code: error.code,
        issues: error.issues ?? undefined,
        httpStatus: error.details?.httpStatus,
        geminiStatus: error.details?.geminiStatus,
        detail: error.details?.detail,
        retryAfterSeconds: error.details?.retryAfterSeconds,
        slot: error.details?.slot,
      },
      error.status as ContentfulStatusCode,
    )
  }
  // Details stay server-side; the client only ever sees a generic message.
  console.error('Unhandled error', error?.name, error?.message)
  return c.json({ error: 'Something went wrong.' }, 500)
})

export default app
