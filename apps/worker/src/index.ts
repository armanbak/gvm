import { Hono } from 'hono'
import { securityHeaders } from './middleware/security'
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
  return c.env.ASSETS.fetch(c.req.raw)
})

app.onError((error, c) => {
  // Details stay server-side; the client only ever sees a generic message.
  console.error('Unhandled error', error?.name, error?.message)
  return c.json({ error: 'Something went wrong.' }, 500)
})

export default app
