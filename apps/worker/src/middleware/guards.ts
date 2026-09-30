import type { MiddlewareHandler } from 'hono'
import { forbidden, unauthorized } from '../lib/http'
import type { AppEnv } from '../types'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Defence in depth against CSRF: the cookie is `SameSite=Strict`, and every
 * mutating request must also carry a custom header that a cross-origin form post
 * cannot set.
 */
export const csrfGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (SAFE_METHODS.has(c.req.method)) return next()
  if (c.req.header('x-requested-with') !== 'wortschatz') {
    throw forbidden('Missing X-Requested-With header.')
  }
  return next()
}

/** Rejects the request when no valid session cookie was presented. */
export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get('userId')) throw unauthorized()
  await next()
}
