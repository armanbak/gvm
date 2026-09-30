import { SELF } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'wortschatz',
}

async function post(path: string, body: unknown, headers: Record<string, string> = JSON_HEADERS) {
  return SELF.fetch(`http://localhost${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
}

async function get(path: string, cookie?: string) {
  return SELF.fetch(`http://localhost${path}`, {
    headers: cookie ? { Cookie: cookie } : {},
  })
}

function sessionCookie(response: Response): string {
  const raw = response.headers.get('set-cookie')
  if (!raw) throw new Error('Expected a Set-Cookie header')
  return raw.split(';')[0]!
}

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
    expect(res.headers.get('referrer-policy')).toBe('same-origin')
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'")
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
    const res = await post('/api/users', { name: 'NoHeader' }, { 'Content-Type': 'application/json' })
    expect(res.status).toBe(403)
  })

  it('signs out by clearing the cookie', async () => {
    const created = await post('/api/users', { name: 'Nima' })
    const cookie = sessionCookie(created)
    const out = await SELF.fetch('http://localhost/api/me/logout', {
      method: 'POST',
      headers: { ...JSON_HEADERS, Cookie: cookie },
    })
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
    const b = (await post('/api/users', { name: 'UserB' })).headers.get('set-cookie')!.split(';')[0]!

    const bProfile = await SELF.fetch('http://localhost/api/me', { headers: { Cookie: b } })
    const bUser = ((await bProfile.json()) as { user: { id: string; name: string } }).user
    expect(bUser.name).toBe('UserB')

    // User A's session cannot address User B's account: the delete requires the
    // signed-in user's own name, so this must fail and leave B intact.
    const attack = await SELF.fetch('http://localhost/api/me', {
      method: 'DELETE',
      headers: { ...JSON_HEADERS, Cookie: a },
      body: JSON.stringify({ name: 'UserB' }),
    })
    expect(attack.status).toBe(409)

    const stillThere = await SELF.fetch('http://localhost/api/me', { headers: { Cookie: b } })
    expect(stillThere.status).toBe(200)
  })

  it('updates settings only for the signed-in user', async () => {
    const a = sessionCookie(await post('/api/users', { name: 'Alpha' }))
    const b = sessionCookie(await post('/api/users', { name: 'Beta' }))

    await SELF.fetch('http://localhost/api/me', {
      method: 'PUT',
      headers: { ...JSON_HEADERS, Cookie: a },
      body: JSON.stringify({
        theme: 'dark',
        showPersian: false,
        defaultModel: 'gemini-3.7-flash',
        askForProofread: true,
      }),
    })

    const afterA = (await (await get('/api/me', a)).json()) as {
      user: { settings: { theme: string } }
    }
    const afterB = (await (await get('/api/me', b)).json()) as {
      user: { settings: { theme: string } }
    }
    expect(afterA.user.settings.theme).toBe('dark')
    expect(afterB.user.settings.theme).toBe('system')
  })

  it('deletes the account and drops the session', async () => {
    const res = await post('/api/users', { name: 'Temp' })
    const cookie = sessionCookie(res)
    const del = await SELF.fetch('http://localhost/api/me', {
      method: 'DELETE',
      headers: { ...JSON_HEADERS, Cookie: cookie },
      body: JSON.stringify({ name: 'Temp' }),
    })
    expect(del.status).toBe(200)
    expect((await get('/api/me', cookie)).status).toBe(401)
    const list = (await (await get('/api/users')).json()) as { users: { name: string }[] }
    expect(list.users.some((u) => u.name === 'Temp')).toBe(false)
  })
})
