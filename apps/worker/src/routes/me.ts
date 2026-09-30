import { Hono } from 'hono'
import { settingsSchema, userNameSchema } from '@wortschatz/shared'
import { z } from 'zod'
import { conflict, forbidden } from '../lib/http'
import { readJson } from '../lib/parse'
import { getDb } from '../repositories/db'
import { deleteUser, getUserById, updateSettings } from '../repositories/users'
import { clearSessionCookie } from '../middleware/session'
import { requireUser } from '../middleware/guards'
import type { AppEnv } from '../types'

/** Signed-in account operations. The user always comes from the session cookie. */
export const meRoutes = new Hono<AppEnv>()

meRoutes.get('/', requireUser, async (c) => {
  const user = await getUserById(getDb(c.env), c.get('userId')!)
  if (!user) {
    clearSessionCookie(c)
    return c.json({ error: 'Sign in to continue.' }, 401)
  }
  return c.json({ user }, 200, { 'Cache-Control': 'no-store' })
})

meRoutes.put('/', requireUser, async (c) => {
  const settings = await readJson(c.req.raw, settingsSchema)
  const user = await updateSettings(getDb(c.env), c.get('userId')!, settings)
  if (!user) throw forbidden()
  return c.json({ user }, 200, { 'Cache-Control': 'no-store' })
})

const deleteAccountSchema = z.object({ name: userNameSchema })

/**
 * Deletes the account and everything it owns in one batch. The client already
 * asked the user to type the name; requiring it again here stops a stray request
 * from wiping an account by accident.
 */
meRoutes.delete('/', requireUser, async (c) => {
  const { name } = await readJson(c.req.raw, deleteAccountSchema)
  const db = getDb(c.env)
  const userId = c.get('userId')!
  const user = await getUserById(db, userId)
  if (!user) throw forbidden()
  if (user.name !== name) throw conflict('The name does not match, so nothing was deleted.')
  await deleteUser(db, userId)
  clearSessionCookie(c)
  return c.json({ ok: true }, 200, { 'Cache-Control': 'no-store' })
})

/** Sign out: drops the cookie. The session row is removed with it. */
meRoutes.post('/logout', async (c) => {
  clearSessionCookie(c)
  return c.json({ ok: true }, 200, { 'Cache-Control': 'no-store' })
})
