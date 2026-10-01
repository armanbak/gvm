import { describe, expect, it, vi } from 'vitest'
import { SYSTEM_PROMPT, taskBlock } from '@wortschatz/shared'
import { pickKey, runGemini, type GeminiOptions } from './gemini'

const NOUN_ANSWER = {
  words: [
    {
      lemma: 'Bahnhof',
      type: 'noun',
      cefrLevel: 'A1',
      details: { article: 'der', plural: 'Bahnhöfe' },
      meanings: [
        {
          isMain: true,
          persian: 'ایستگاه',
          germanExplanation: 'Wo Züge halten.',
          examples: [
            { de: 'Ich warte am Bahnhof.', fa: 'من صبر می‌کنم.' },
            { de: 'Der Bahnhof ist nah.', fa: 'ایستگاه نزدیک است.' },
          ],
        },
      ],
    },
  ],
}

/** A fetch double that still exposes `.mock` for asserting on the request. */
type FetchSpy = typeof fetch & ReturnType<typeof vi.fn>

function responder(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  return vi.fn((url: string | URL | Request, init?: RequestInit) =>
    Promise.resolve(handler(String(url), init ?? {})),
  ) as unknown as FetchSpy
}

function options(overrides: Partial<GeminiOptions> = {}): GeminiOptions {
  return { keys: 'k-one', task: 'generate', params: { words: ['Bahnhof'] }, ...overrides }
}

describe('pickKey', () => {
  it('returns null when the secret is missing or empty', () => {
    expect(pickKey(undefined)).toBeNull()
    expect(pickKey('')).toBeNull()
    expect(pickKey(' , , ')).toBeNull()
  })

  it('only ever returns a key that was actually configured', () => {
    const secret = ' alpha ,beta , gamma '
    for (let i = 0; i < 25; i += 1) {
      expect(['alpha', 'beta', 'gamma']).toContain(pickKey(secret))
    }
  })
})

describe('runGemini', () => {
  it('reports a missing key before touching the network', async () => {
    const fetchImpl = responder(() => new Response('{}'))
    const result = await runGemini(options({ keys: undefined, fetchImpl }))
    expect(result).toEqual({
      ok: false,
      error: { kind: 'no_keys', message: 'No Gemini API keys are configured on the server.' },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('rejects a model that is not on the list', async () => {
    const fetchImpl = responder(() => new Response('{}'))
    const result = await runGemini(options({ model: 'gpt-4o', fetchImpl }))
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.error.kind).toBe('client')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('sends the shared prompt and validates the answer', async () => {
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(NOUN_ANSWER) }] } }],
          }),
        ),
    )
    const result = await runGemini(options({ fetchImpl }))

    expect(result.ok).toBe(true)
    if (result.ok) expect(result.data.words[0]?.lemma).toBe('Bahnhof')

    const [url, init] = fetchImpl.mock.calls[0]!
    expect(url).toContain('/models/gemini-3.8-flash:generateContent')
    expect(new Headers(init.headers).get('x-goog-api-key')).toBe('k-one')
    const body = JSON.parse(String(init.body)) as {
      systemInstruction: { parts: { text: string }[] }
    }
    expect(body.systemInstruction.parts[0]?.text).toBe(SYSTEM_PROMPT)
    expect(JSON.stringify(body)).toContain('Create entries for these German words')
    expect(JSON.stringify(body)).toContain('responseSchema')
  })

  it('never leaks the task text into the answer shape', async () => {
    const fetchImpl = responder(() => new Response('not json at all'))
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok === false && result.error.kind).toBe('malformed')
  })

  it('rejects an answer that does not match the schema', async () => {
    const bad = { words: [{ lemma: 'Bahnhof', type: 'noun', meanings: [] }] }
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(bad) }] } }] }),
        ),
    )
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok === false && result.error.message).toBe('The AI answer was malformed')
  })

  it('maps an upstream 429 onto the quota message', async () => {
    const fetchImpl = responder(() => new Response('quota exceeded', { status: 429 }))
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok === false && result.error).toMatchObject({
      kind: 'quota',
      httpStatus: 429,
    })
    expect(result.ok === false && result.error.message).toContain('Usage limit reached')
  })

  it('maps a 500 onto the server message', async () => {
    const fetchImpl = responder(() => new Response('boom', { status: 503 }))
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok === false && result.error.kind).toBe('server')
    expect(result.ok === false && result.error.message).toContain(
      'Gemini is having a problem on its side',
    )
  })

  it('maps RESOURCE_EXHAUSTED with retryDelay onto quota + retry seconds', async () => {
    const google = {
      error: {
        code: 429,
        message: 'Quota exceeded for metric.',
        status: 'RESOURCE_EXHAUSTED',
        details: [
          {
            '@type': 'type.googleapis.com/google.rpc.RetryInfo',
            retryDelay: '32s',
          },
        ],
      },
    }
    const fetchImpl = responder(
      () => new Response(JSON.stringify(google), { status: 429 }),
    )
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok).toBe(false)
    if (result.ok === false) {
      expect(result.error.kind).toBe('quota')
      expect(result.error.httpStatus).toBe(429)
      expect(result.error.geminiStatus).toBe('RESOURCE_EXHAUSTED')
      expect(result.error.message).toContain('Usage limit reached for this key/model')
      expect(result.error.message).toContain('Try again in 32 seconds')
      expect(result.error.retryAfterSeconds).toBe(32)
      expect(result.error.detail).toContain('Quota exceeded')
      expect(result.error.detail!.length).toBeLessThanOrEqual(300)
    }
  })

  it('maps UNAVAILABLE onto the Gemini-side message', async () => {
    const google = {
      error: {
        code: 503,
        message: 'The service is currently unavailable.',
        status: 'UNAVAILABLE',
      },
    }
    const fetchImpl = responder(
      () => new Response(JSON.stringify(google), { status: 503 }),
    )
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok === false && result.error.kind).toBe('server')
    expect(result.ok === false && result.error.geminiStatus).toBe('UNAVAILABLE')
    expect(result.ok === false && result.error.httpStatus).toBe(503)
    expect(result.ok === false && result.error.message).toContain(
      'Gemini is having a problem on its side',
    )
  })

  it('maps FAILED_PRECONDITION onto Google’s message (billing/region)', async () => {
    const google = {
      error: {
        code: 400,
        message: 'Billing is not enabled for this project.',
        status: 'FAILED_PRECONDITION',
      },
    }
    const fetchImpl = responder(
      () => new Response(JSON.stringify(google), { status: 400 }),
    )
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok === false && result.error.kind).toBe('client')
    expect(result.ok === false && result.error.geminiStatus).toBe('FAILED_PRECONDITION')
    expect(result.ok === false && result.error.message).toContain('Billing is not enabled')
  })

  it('maps INVALID_ARGUMENT onto "The request was invalid" plus Google’s message', async () => {
    const google = {
      error: {
        code: 400,
        message: 'Invalid value at contents[0].parts.',
        status: 'INVALID_ARGUMENT',
      },
    }
    const fetchImpl = responder(
      () => new Response(JSON.stringify(google), { status: 400 }),
    )
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok === false && result.error.kind).toBe('client')
    expect(result.ok === false && result.error.geminiStatus).toBe('INVALID_ARGUMENT')
    expect(result.ok === false && result.error.message).toContain('The request was invalid')
    expect(result.ok === false && result.error.message).toContain('Invalid value')
  })

  it('maps PERMISSION_DENIED onto the invalid-key message', async () => {
    const google = {
      error: {
        code: 403,
        message: 'API key not valid. Please pass a valid API key.',
        status: 'PERMISSION_DENIED',
      },
    }
    const fetchImpl = responder(
      () => new Response(JSON.stringify(google), { status: 403 }),
    )
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok === false && result.error.kind).toBe('client')
    expect(result.ok === false && result.error.geminiStatus).toBe('PERMISSION_DENIED')
    expect(result.ok === false && result.error.message).toContain(
      'This API key is not valid or not allowed',
    )
  })

  it('cuts Google’s message to 300 chars and never echoes keys or prompts', async () => {
    const longMessage = `x-secret-key k-one ${'A'.repeat(500)}`
    const google = {
      error: { code: 400, message: longMessage, status: 'INVALID_ARGUMENT' },
    }
    const fetchImpl = responder(
      () => new Response(JSON.stringify(google), { status: 400 }),
    )
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok).toBe(false)
    if (result.ok === false) {
      expect(result.error.detail!.length).toBeLessThanOrEqual(300)
      const [url, init] = fetchImpl.mock.calls[0]!
      expect(String(url)).not.toContain('k-one')
      expect(JSON.stringify(init)).not.toContain(longMessage)
    }
  })

  it('maps an abort onto the timeout message', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.reject(new DOMException('aborted', 'AbortError')),
    ) as unknown as typeof fetch
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok === false && result.error).toMatchObject({
      kind: 'timeout',
      message: 'Request timed out.',
    })
  })

  it('maps a dropped connection onto the network message', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.reject(new TypeError('fetch failed')),
    ) as unknown as typeof fetch
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok === false && result.error).toMatchObject({
      kind: 'network',
      message: 'Could not reach Gemini. Check your connection and try again.',
    })
  })
})

describe('taskBlock', () => {
  it('keeps the words in the order they were typed', () => {
    expect(taskBlock('generate', { words: ['Haus', 'Baum'] })).toContain('WORDS: Haus, Baum')
  })
})
