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
      message: 'This key hit its usage limit. Try again later or pick another model.',
    })
  })

  it('maps a 500 onto the server message', async () => {
    const fetchImpl = responder(() => new Response('boom', { status: 503 }))
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok === false && result.error.kind).toBe('server')
    expect(result.ok === false && result.error.message).toContain('error 503')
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
