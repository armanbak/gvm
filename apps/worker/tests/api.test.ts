import { describe, expect, it } from 'vitest'
import { get, json, post, request, sessionCookie } from './helpers'

describe('health and security headers', () => {
  it('answers /api/health with no-store', async () => {
    const res = await get('/api/health')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual({ ok: true, service: 'wortschatz' })
  })

  it('sets the strict header set on every response', async () => {
    const res = await get('/api/health')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('x-frame-options')).toBe('DENY')
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'")
    // Local video files and speaking recordings play from blob: object URLs;
    // without an explicit media-src they fall back to default-src and are
    // blocked in production (dev sends no CSP, so it looked prod-only).
    expect(res.headers.get('content-security-policy')).toContain("media-src 'self' blob:")
    // Spoken review records with getUserMedia, which a `microphone=()` header
    // would disable even after the learner allows the site permission.
    expect(res.headers.get('permissions-policy')).toContain('microphone=(self)')
  })
})

describe('sessions', () => {
  it('creates a user and issues an HttpOnly SameSite=Strict cookie', async () => {
    const res = await post('/api/users', { name: 'Arman' })
    expect(res.status).toBe(201)
    const setCookie = res.headers.get('set-cookie')!
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('SameSite=Strict')
    expect(setCookie).toContain('Secure')
    expect(setCookie).toContain('Path=/')

    const cookie = sessionCookie(res)
    const me = await get('/api/me', cookie)
    expect(me.status).toBe(200)
    const body = (await me.json()) as { user: { name: string; settings: { theme: string } } }
    expect(body.user.name).toBe('Arman')
    expect(body.user.settings.theme).toBe('system')
  })

  it('rejects unauthenticated access to /api/me', async () => {
    expect((await get('/api/me')).status).toBe(401)
  })

  it('rejects names that are too short or too long', async () => {
    expect((await post('/api/users', { name: 'A' })).status).toBe(400)
    expect((await post('/api/users', { name: 'x'.repeat(31) })).status).toBe(400)
  })

  it('rejects a duplicate user name', async () => {
    await post('/api/users', { name: 'Sahar' })
    const again = await post('/api/users', { name: 'Sahar' })
    expect(again.status).toBe(409)
  })

  it('requires the custom CSRF header on mutating requests', async () => {
    const res = await post(
      '/api/users',
      { name: 'NoHeader' },
      {
        headers: { 'Content-Type': 'application/json' },
      },
    )
    expect(res.status).toBe(403)
  })

  it('signs out by clearing the cookie', async () => {
    const created = await post('/api/users', { name: 'Nima' })
    const cookie = sessionCookie(created)
    const out = await request('/api/me/logout', { method: 'POST', cookie })
    expect(out.status).toBe(200)
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0')
  })

  it('404s for an unknown user id', async () => {
    const res = await post('/api/users/00000000000000000000000000/login', {})
    expect(res.status).toBe(404)
  })
})

describe('per-user isolation', () => {
  it('never lets one user read or delete another account', async () => {
    const a = sessionCookie(await post('/api/users', { name: 'UserA' }))
    const b = sessionCookie(await post('/api/users', { name: 'UserB' }))

    const bProfile = await get('/api/me', b)
    const bUser = await json<{ user: { id: string; name: string } }>(bProfile)
    expect(bUser.user.name).toBe('UserB')

    // User A's session cannot address User B's account: the delete requires the
    // signed-in user's own name, so this must fail and leave B intact.
    const attack = await request('/api/me', {
      method: 'DELETE',
      cookie: a,
      body: { name: 'UserB' },
    })
    expect(attack.status).toBe(409)

    expect((await get('/api/me', b)).status).toBe(200)
  })

  it('updates settings only for the signed-in user', async () => {
    const a = sessionCookie(await post('/api/users', { name: 'Alpha' }))
    const b = sessionCookie(await post('/api/users', { name: 'Beta' }))

    await request('/api/me', {
      method: 'PUT',
      cookie: a,
      body: {
        theme: 'dark',
        showPersian: false,
        defaultModel: 'gemini-3.7-flash',
        askForProofread: true,
      },
    })

    const afterA = await json<{ user: { settings: { theme: string } } }>(await get('/api/me', a))
    const afterB = await json<{ user: { settings: { theme: string } } }>(await get('/api/me', b))
    expect(afterA.user.settings.theme).toBe('dark')
    expect(afterB.user.settings.theme).toBe('system')
  })

  it('deletes the account and drops the session', async () => {
    const res = await post('/api/users', { name: 'Temp' })
    const cookie = sessionCookie(res)
    const del = await request('/api/me', { method: 'DELETE', cookie, body: { name: 'Temp' } })
    expect(del.status).toBe(200)
    expect((await get('/api/me', cookie)).status).toBe(401)
    const list = await json<{ users: { name: string }[] }>(await get('/api/users'))
    expect(list.users.some((u) => u.name === 'Temp')).toBe(false)
  })
})
