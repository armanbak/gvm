import { getCookie } from 'hono/cookie'
import type { Context, MiddlewareHandler } from 'hono'
import { sha256Hex } from '../lib/crypto'
import { getDb } from '../repositories/db'
import { findUserIdByToken, SESSION_TTL_SECONDS } from '../repositories/sessions'
import type { AppEnv } from '../types'

export const SESSION_COOKIE = 'wortschatz_session'

/**
 * Reads the session cookie (web) or a bearer token (native app) and exposes the
 * signed-in user id as a context variable. Never trusts a `userId` supplied by
 * the client. Both credentials are the same opaque session token; only the
 * transport differs.
 */
export const sessionMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  let token = getCookie(c, SESSION_COOKIE)
  if (!token) {
    const authorization = c.req.header('authorization')
    if (authorization?.toLowerCase().startsWith('bearer ')) {
      token = authorization.slice(7).trim()
    }
  }
  if (token) {
    const userId = await findUserIdByToken(getDb(c.env), await sha256Hex(token))
    if (userId) c.set('userId', userId)
  }
  await next()
}

/** Writes the session cookie with the flags required by the spec. */
export function setSessionCookie(c: Context, token: string) {
  c.header(
    'Set-Cookie',
    serializeCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/',
      maxAge: SESSION_TTL_SECONDS,
    }),
    { append: true },
  )
}

export function clearSessionCookie(c: Context) {
  c.header(
    'Set-Cookie',
    serializeCookie(SESSION_COOKIE, '', {
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/',
      maxAge: 0,
    }),
    { append: true },
  )
}

interface CookieOptions {
  httpOnly: boolean
  secure: boolean
  sameSite: 'Strict'
  path: string
  maxAge: number
}

/** Cookie serialiser kept local so `Set-Cookie` can be appended more than once. */
function serializeCookie(name: string, value: string, options: CookieOptions): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${options.path}`,
    `Max-Age=${options.maxAge}`,
    `SameSite=${options.sameSite}`,
  ]
  if (options.httpOnly) parts.push('HttpOnly')
  if (options.secure) parts.push('Secure')
  return parts.join('; ')
}
