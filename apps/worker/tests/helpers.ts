import { SELF } from 'cloudflare:test'

/** Header set every mutating request must carry (the CSRF header included). */
export const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'wortschatz',
}

interface RequestInit_ {
  method?: string
  body?: unknown
  cookie?: string
  headers?: Record<string, string>
}

export async function request(path: string, init: RequestInit_ = {}): Promise<Response> {
  const { method = 'GET', body, cookie, headers } = init
  // Mutating requests default to the CSRF header set; passing `headers` replaces
  // that default entirely, which is how the guard tests strip the header out.
  const base = headers ?? (method === 'GET' || method === 'HEAD' ? {} : JSON_HEADERS)
  return SELF.fetch(`http://localhost${path}`, {
    method,
    headers: { ...base, ...(cookie ? { Cookie: cookie } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}

export const get = (path: string, cookie?: string) => request(path, { cookie })
export const post = (path: string, body?: unknown, opts: RequestInit_ = {}) =>
  request(path, { ...opts, method: 'POST', body })
export const put = (path: string, body?: unknown, opts: RequestInit_ = {}) =>
  request(path, { ...opts, method: 'PUT', body })
export const del = (path: string, body?: unknown, opts: RequestInit_ = {}) =>
  request(path, { ...opts, method: 'DELETE', body })

/** Reads the session cookie out of a sign-in response. */
export function sessionCookie(response: Response): string {
  const raw = response.headers.get('set-cookie')
  if (!raw) throw new Error('Expected a Set-Cookie header')
  return raw.split(';')[0]!
}

export async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T
}

/** Creates an account and returns its session cookie. */
export async function signUp(name: string): Promise<string> {
  const response = await post('/api/users', { name })
  if (response.status !== 201) throw new Error(`signUp("${name}") failed: ${response.status}`)
  return sessionCookie(response)
}

export async function createCategory(cookie: string, name: string, color = 'slate') {
  const response = await post('/api/categories', { name, color }, { cookie })
  return json<{ category: { id: string; name: string } }>(response).then((r) => r.category)
}

export async function createSection(cookie: string, categoryId: string, name: string) {
  const response = await post('/api/sections', { categoryId, name }, { cookie })
  return json<{ section: { id: string; categoryId: string; name: string } }>(response).then(
    (r) => r.section,
  )
}

/** A minimal but fully valid noun: one main meaning, two examples. */
export function sampleWord(lemma: string, overrides: Record<string, unknown> = {}) {
  return {
    type: 'noun',
    lemma,
    cefrLevel: 'A1',
    isImportant: false,
    knownStatus: 'unknown',
    notes: null,
    details: { article: 'der', plural: 'die Dinge' },
    meanings: [
      {
        persian: 'یک واژه‌ی نمونه',
        germanExplanation: 'Ein Beispielwort.',
        persianNote: null,
        preposition: null,
        prepositionCase: null,
        isMain: true,
        examples: [
          { german: 'Das ist ein Beispiel.' },
          { german: 'Noch ein Beispiel.' },
        ],
      },
    ],
    ...overrides,
  }
}

export async function createWord(
  cookie: string,
  word: Record<string, unknown>,
  sectionIds: string[] = [],
  categoryIds: string[] = [],
) {
  const response = await post('/api/words', { word, sectionIds, categoryIds }, { cookie })
  return json<{
    word: {
      id: string
      lemma: string
      sectionIds: string[]
      categoryIds: string[]
      meanings: { isMain: boolean }[]
    }
  }>(response).then((r) => r.word)
}

/** Runs a word action and fails loudly if the API rejected it. */
export async function runAction(cookie: string, action: Record<string, unknown>) {
  const response = await post('/api/words/actions', action, { cookie })
  if (response.status !== 200) throw new Error(`action failed: ${response.status}`)
  return json<{ affected: number; deleted: number; unlinked: number }>(response)
}
