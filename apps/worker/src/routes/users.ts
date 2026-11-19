import { Hono } from 'hono'
import { createUserSchema } from '@wortschatz/shared'
import { conflict, notFound } from '../lib/http'
import { readJson } from '../lib/parse'
import { randomToken, sha256Hex } from '../lib/crypto'
import { getDb } from '../repositories/db'
import { createSession } from '../repositories/sessions'
import { createUser, getUserById, getUserByName, listUsers } from '../repositories/users'
import { setSessionCookie } from '../middleware/session'
import type { AppEnv } from '../types'

/** Public user list + account creation. Signing in is a separate call. */
export const usersRoutes = new Hono<AppEnv>()

usersRoutes.get('/', async (c) => {
  const users = await listUsers(getDb(c.env))
  return c.json({ users }, 200, { 'Cache-Control': 'no-store' })
})

usersRoutes.post('/', async (c) => {
  const { name } = await readJson(c.req.raw, createUserSchema)
  const db = getDb(c.env)
  if (await getUserByName(db, name)) {
    throw conflict('A user with that name already exists.')
  }
  const user = await createUser(db, name)
  const token = randomToken()
  await createSession(db, user.id, await sha256Hex(token))
  // The native app cannot rely on a cookie jar, so it asks for the same
  // session token in the body. The web path keeps the HttpOnly cookie.
  if (c.req.header('x-native-auth') === '1') {
    return c.json({ user, token }, 201, { 'Cache-Control': 'no-store' })
  }
  setSessionCookie(c, token)
  return c.json({ user }, 201, { 'Cache-Control': 'no-store' })
})

/** Tapping an existing user card signs in as that user. */
usersRoutes.post('/:id/login', async (c) => {
  const db = getDb(c.env)
  const user = await getUserById(db, c.req.param('id'))
  if (!user) throw notFound('That user no longer exists.')
  const token = randomToken()
  await createSession(db, user.id, await sha256Hex(token))
  if (c.req.header('x-native-auth') === '1') {
    return c.json({ user, token }, 200, { 'Cache-Control': 'no-store' })
  }
  setSessionCookie(c, token)
  return c.json({ user }, 200, { 'Cache-Control': 'no-store' })
})
