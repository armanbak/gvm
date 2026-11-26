import { describe, expect, it, vi } from 'vitest'
import {
  CLASSIC_SYSTEM_PROMPT,
  INSTANT_FORM_HINTS_RULE,
  PERSIAN_ONLY_SYSTEM_PROMPT,
  REVIEW_SYSTEM_PROMPT,
  SPEAK_SYSTEM_PROMPT,
  SYSTEM_PROMPT,
  taskBlock,
  type AiWord,
} from '@wortschatz/shared'
import { pickKey, pickKeyForSlot, runGemini, splitKeys, type GeminiOptions } from './gemini'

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
          examples: [{ de: 'Ich warte am Bahnhof.' }, { de: 'Der Bahnhof ist nah.' }],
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

describe('pickKeyForSlot', () => {
  it('maps each batch to its own slot in fixed order, cycling when outnumbered', () => {
    const secret = 'k0,k1,k2'
    expect(pickKeyForSlot(secret, 0)).toBe('k0')
    expect(pickKeyForSlot(secret, 1)).toBe('k1')
    expect(pickKeyForSlot(secret, 2)).toBe('k2')
    expect(pickKeyForSlot(secret, 3)).toBe('k0')
    expect(pickKeyForSlot(secret, 4)).toBe('k1')
  })

  it('returns null without configured keys', () => {
    expect(pickKeyForSlot(undefined, 0)).toBeNull()
    expect(splitKeys(' , ')).toEqual([])
  })

  it('accepts commas, semicolons, whitespace and duplicates', () => {
    expect(splitKeys(' k0, k1;k2\nk3 ')).toEqual(['k0', 'k1', 'k2', 'k3'])
    expect(splitKeys('"k0", \'k1\', k0')).toEqual(['k0', 'k1'])
    expect(splitKeys(';; , \n')).toEqual([])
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
    if (result.ok && 'words' in result.data) {
      expect((result.data.words as AiWord[])[0]?.lemma).toBe('Bahnhof')
    } else {
      expect.unreachable('expected a word answer')
    }

    const [url, init] = fetchImpl.mock.calls[0]!
    expect(url).toContain('/models/gemini-3.5-flash-lite:generateContent')
    expect(new Headers(init.headers).get('x-goog-api-key')).toBe('k-one')
    const body = JSON.parse(String(init.body)) as {
      systemInstruction: { parts: { text: string }[] }
      generationConfig: {
        temperature?: number
        thinkingConfig?: { thinkingLevel?: string }
      }
    }
    expect(body.systemInstruction.parts[0]?.text).toBe(SYSTEM_PROMPT)
    expect(JSON.stringify(body)).toContain('Create entries for these German words')
    expect(JSON.stringify(body)).toContain('responseSchema')
    expect(body.generationConfig.temperature).toBe(0.2)
    expect(body.generationConfig.thinkingConfig).toMatchObject({ thinkingLevel: 'medium' })
  })

  it('sends the classic prompt when the settings ask for it', async () => {
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(NOUN_ANSWER) }] } }],
          }),
        ),
    )
    const result = await runGemini(
      options({ params: { words: ['Bahnhof'], promptVersion: 'classic' }, fetchImpl }),
    )

    expect(result.ok).toBe(true)
    const [, init] = fetchImpl.mock.calls[0]!
    const body = JSON.parse(String(init.body)) as {
      systemInstruction: { parts: { text: string }[] }
    }
    expect(body.systemInstruction.parts[0]?.text).toBe(CLASSIC_SYSTEM_PROMPT)
  })

  it('sends the review prompt with the photo inline and validates the review', async () => {
    const review = {
      correctedText: 'Ich habe Hunger.',
      summary: 'Fast perfekt.',
      grade: { score: 95, examGrade: 1, cefr: 'A1', verdict: 'Sehr gute Leistung.' },
      sections: [],
      issues: [],
    }
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(review) }] } }],
          }),
        ),
    )
    const result = await runGemini(
      options({
        task: 'review_text',
        params: {
          text: 'Ich habe hunger',
          targetLevel: 'A1',
          hasImage: true,
          image: { mimeType: 'image/jpeg', data: 'aGVsbG8=' },
        },
        fetchImpl,
      }),
    )

    expect(result.ok).toBe(true)
    if (result.ok && 'correctedText' in result.data) {
      expect(result.data.correctedText).toBe('Ich habe Hunger.')
    } else {
      expect.unreachable('expected a review answer')
    }

    const [, init] = fetchImpl.mock.calls[0]!
    const body = JSON.parse(String(init.body)) as {
      systemInstruction: { parts: { text: string }[] }
      contents: { parts: Record<string, unknown>[] }[]
      generationConfig: {
        temperature?: number
        thinkingConfig?: { thinkingLevel?: string }
      }
    }
    expect(body.systemInstruction.parts[0]?.text).toBe(REVIEW_SYSTEM_PROMPT)
    expect(body.contents[0]?.parts).toHaveLength(2)
    expect(body.contents[0]?.parts[1]).toMatchObject({
      inlineData: { mimeType: 'image/jpeg', data: 'aGVsbG8=' },
    })
    // Examiner behaviour never shifts under a word-generation setting.
    expect(body.generationConfig.temperature).toBeUndefined()
    expect(body.generationConfig.thinkingConfig).toBeUndefined()
  })

  it('sends a text-only review without an image part', async () => {
    const review = {
      correctedText: 'Ich habe Hunger.',
      summary: 'Fast perfekt.',
      grade: { score: 95, examGrade: 1, cefr: 'A1', verdict: 'Sehr gute Leistung.' },
      sections: [],
      issues: [],
    }
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(review) }] } }],
          }),
        ),
    )
    const result = await runGemini(
      options({
        task: 'review_text',
        params: { text: 'Ich habe hunger', targetLevel: 'A1' },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(true)
    const [, init] = fetchImpl.mock.calls[0]!
    const body = JSON.parse(String(init.body)) as {
      contents: { parts: Record<string, unknown>[] }[]
    }
    expect(body.contents[0]?.parts).toHaveLength(1)
  })

  it('sends the speaking prompt with the recording inline and validates the answer', async () => {
    const speech = {
      transcript: 'Ich koche gern weil es entspannt mich.',
      summary: 'Klare Aussprache, ein Grammatikfehler.',
      grade: { score: 78, examGrade: 3, cefr: 'B1', verdict: 'Solide B1-Leistung.' },
      sections: [{ kind: 'pronunciation', comment: 'Die Endungen sind oft zu kurz.', cefr: 'B1' }],
      issues: [
        {
          category: 'grammar',
          heard: 'weil es entspannt mich',
          suggestion: 'weil es mich entspannt',
          explanation: 'Im Nebensatz steht das konjugierte Verb am Ende.',
          severity: 'medium',
        },
        { category: 'grammar', heard: '', suggestion: 'x' },
      ],
      followUps: ['Warum kochst du gern?'],
    }
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(speech) }] } }],
          }),
        ),
    )
    const result = await runGemini(
      options({
        task: 'speak_review',
        params: {
          speechMode: 'pronunciation',
          speechTarget: 'Ich koche gern.',
          hasAudio: true,
          audio: { mimeType: 'audio/webm', data: 'aGVsbG8=' },
          level: 'B1',
        },
        fetchImpl,
      }),
    )

    expect(result.ok).toBe(true)
    if (result.ok && 'transcript' in result.data) {
      expect(result.data.transcript).toBe(speech.transcript)
      // The malformed second finding is reported, not fatal.
      expect(result.data.issues).toHaveLength(1)
      expect(result.invalid).toHaveLength(1)
    } else {
      expect.unreachable('expected a speech answer')
    }

    const [, init] = fetchImpl.mock.calls[0]!
    const body = JSON.parse(String(init.body)) as {
      systemInstruction: { parts: { text: string }[] }
      contents: { parts: Record<string, unknown>[] }[]
      generationConfig: {
        responseSchema?: Record<string, unknown>
        temperature?: number
        thinkingConfig?: { thinkingLevel?: string }
      }
    }
    expect(body.systemInstruction.parts[0]?.text).toBe(SPEAK_SYSTEM_PROMPT)
    expect(body.contents[0]?.parts).toHaveLength(2)
    expect(body.contents[0]?.parts[1]).toMatchObject({
      inlineData: { mimeType: 'audio/webm', data: 'aGVsbG8=' },
    })
    expect(JSON.stringify(body.contents[0]?.parts[0])).toContain('TARGET SENTENCE: Ich koche gern.')
    expect(JSON.stringify(body.generationConfig.responseSchema)).toContain('transcript')
    // Examiner behaviour never shifts under a word-generation setting.
    expect(body.generationConfig.temperature).toBeUndefined()
    expect(body.generationConfig.thinkingConfig).toBeUndefined()
  })

  it('pins a batch index to its own key slot, cycling when outnumbered', async () => {
    const success = () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(NOUN_ANSWER) }] } }],
        }),
      )
    const seen: string[] = []
    const fetchImpl = responder((_, init) => {
      seen.push(new Headers(init.headers).get('x-goog-api-key') ?? '')
      return success()
    })
    for (const [slot, expected] of [
      [0, 'k0'],
      [1, 'k1'],
      [2, 'k2'],
      [3, 'k0'],
    ] as const) {
      seen.length = 0
      const result = await runGemini(options({ keys: 'k0,k1,k2', keyIndex: slot, fetchImpl }))
      expect(result.ok).toBe(true)
      expect(seen).toEqual([expected])
    }
  })

  it('shifts slots by the run offset so small runs spread across keys', async () => {
    const success = () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(NOUN_ANSWER) }] } }],
        }),
      )
    const seen: string[] = []
    const fetchImpl = responder((_, init) => {
      seen.push(new Headers(init.headers).get('x-goog-api-key') ?? '')
      return success()
    })
    // Same batch index, different run offsets → different keys.
    for (const [offset, expected] of [
      [0, 'k0'],
      [1, 'k1'],
      [4, 'k1'],
    ] as const) {
      seen.length = 0
      const result = await runGemini(
        options({ keys: 'k0,k1,k2', keyIndex: 0, keyOffset: offset, fetchImpl }),
      )
      expect(result.ok).toBe(true)
      expect(seen).toEqual([expected])
    }
  })

  it('sends each instant request to exactly one key in wrapping queue order', async () => {
    const success = () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      persian: 'شروع کردن',
                      persianNote: null,
                      lemma: 'anfangen',
                      formNote: 'فعل جداشدنی',
                    }),
                  },
                ],
              },
            },
          ],
        }),
      )
    const seen: string[] = []
    const fetchImpl = responder((_, init) => {
      seen.push(new Headers(init.headers).get('x-goog-api-key') ?? '')
      return success()
    })
    for (const [offset, expected] of [
      [0, 'k0'],
      [1, 'k1'],
      [2, 'k2'],
      [3, 'k0'],
      [4, 'k1'],
    ] as const) {
      seen.length = 0
      const result = await runGemini(
        options({
          keys: 'k0,k1,k2',
          task: 'persian_only',
          keyOffset: offset,
          params: { selection: 'anfangen', context: 'Ich fange morgen an' },
          fetchImpl,
        }),
      )
      expect(result.ok).toBe(true)
      expect(seen).toEqual([expected])
      if (result.ok && 'persian' in result.data) {
        expect(result.model).toBe('gemini-3.5-flash-lite')
        expect(result.slot).toEqual({ index: offset % 3, count: 3, tried: [offset % 3] })
      } else {
        expect.unreachable('expected a Persian answer')
      }
    }
  })

  it('shows the selected key error and leaves the next key for Retry', async () => {
    const seen: string[] = []
    const quota = responder((_, init) => {
      seen.push(new Headers(init.headers).get('x-goog-api-key') ?? '')
      return new Response('quota exceeded', { status: 429 })
    })
    const call = (keyOffset: number) =>
      runGemini(
        options({
          keys: 'k0,k1',
          task: 'persian_only',
          keyOffset,
          params: { selection: 'anfangen', context: 'Ich fange morgen an' },
          fetchImpl: quota,
        }),
      )

    const first = await call(0)
    expect(seen).toEqual(['k0'])
    expect(first.ok).toBe(false)
    if (first.ok === false) {
      expect(first.error.kind).toBe('quota')
      expect(first.error.message).toContain('Usage limit reached')
      expect(first.error.message).not.toContain('All 2 configured')
      expect(first.slot).toEqual({ index: 0, count: 2, tried: [0] })
    } else {
      expect.unreachable('expected a quota failure')
    }

    // Retry is a new request, so it takes the next key instead of replaying k0.
    seen.length = 0
    const second = await call(1)
    expect(seen).toEqual(['k1'])
    if (second.ok === false) {
      expect(second.slot).toEqual({ index: 1, count: 2, tried: [1] })
    } else {
      expect.unreachable('expected a quota failure')
    }

    // The queue wraps back to the first key after the last one.
    seen.length = 0
    expect((await call(2)).ok).toBe(false)
    expect(seen).toEqual(['k0'])
  })

  it('does not retry an instant failure on another key or model', async () => {
    for (const status of [429, 503] as const) {
      const calls: string[] = []
      const fetchImpl = responder((url) => {
        calls.push(String(url))
        return new Response('nope', { status })
      })
      const result = await runGemini(
        options({
          keys: 'k0,k1,k2',
          task: 'persian_only',
          keyOffset: 1,
          params: { selection: 'anfangen', context: 'Ich fange morgen an' },
          fetchImpl,
        }),
      )
      expect(result.ok).toBe(false)
      expect(calls).toHaveLength(1)
      expect(calls[0]).toContain('/models/gemini-3.5-flash-lite:')
    }
  })

  it('picks one key when an instant request has no queue offset', async () => {
    const seen: string[] = []
    const fetchImpl = responder((_, init) => {
      seen.push(new Headers(init.headers).get('x-goog-api-key') ?? '')
      return new Response('quota exceeded', { status: 429 })
    })
    const result = await runGemini(
      options({
        keys: 'k0,k1,k2',
        task: 'persian_only',
        params: { selection: 'anfangen', context: 'Ich fange morgen an' },
        fetchImpl,
      }),
    )
    expect(seen).toHaveLength(1)
    expect(['k0', 'k1', 'k2']).toContain(seen[0])
    if (result.ok === false && result.slot) {
      expect(result.slot.tried).toEqual([result.slot.index])
    } else {
      expect.unreachable('expected a quota failure')
    }
  })

  it('times out a stalled instant request after one attempt', async () => {
    vi.useFakeTimers()
    try {
      const calls: string[] = []
      const fetchImpl = responder((url, init) => {
        calls.push(String(url))
        return new Promise<Response>((_, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          )
        })
      })
      let settled = false
      const pending = runGemini(
        options({
          keys: 'k0,k1,k2',
          task: 'persian_only',
          keyOffset: 0,
          params: { selection: 'anfangen', context: 'Ich fange morgen an' },
          fetchImpl,
        }),
      ).finally(() => {
        settled = true
      })
      // The single-key instant path has no hedge or fallback, so it owns the
      // whole budget; the old 4 s clock aborted cold starts before they spoke.
      await vi.advanceTimersByTimeAsync(4_000)
      expect(settled).toBe(false)
      await vi.advanceTimersByTimeAsync(6_000)
      const result = await pending
      expect(result.ok).toBe(false)
      expect(result.ok === false && result.error.kind).toBe('timeout')
      expect(calls).toHaveLength(1)
      expect(calls[0]).toContain('/models/gemini-3.5-flash-lite:')
    } finally {
      vi.useRealTimers()
    }
  })

  it('tries the next keys on quota and discloses every attempt', async () => {
    const success = new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify(NOUN_ANSWER) }] } }],
      }),
    )
    const seen: string[] = []
    const fetchImpl = responder((_, init) => {
      const key = new Headers(init.headers).get('x-goog-api-key') ?? ''
      seen.push(key)
      if (key === 'k0') return new Response('quota exceeded', { status: 429 })
      return success.clone()
    })
    const result = await runGemini(options({ keys: 'k0,k1', keyIndex: 0, fetchImpl }))
    expect(result.ok).toBe(true)
    expect(seen).toEqual(['k0', 'k1'])
    if (result.ok) {
      expect(result.slot).toMatchObject({ index: 1, count: 2, tried: [0, 1] })
      expect(result.invalid).toEqual([])
    }
  })

  it('reports quota with tried slots without claiming every key is exhausted', async () => {
    const quota = responder(() => new Response('quota exceeded', { status: 429 }))
    const exhausted = await runGemini(options({ keys: 'k0,k1', keyIndex: 0, fetchImpl: quota }))
    expect(exhausted.ok).toBe(false)
    if (exhausted.ok === false) {
      expect(exhausted.error.kind).toBe('quota')
      expect(exhausted.error.message).toContain('Usage limit reached')
      // A 429 can be a short per-minute limit; never turn one failed request
      // into a claim that the configured keys are permanently exhausted.
      expect(exhausted.error.message).not.toContain('All 2 configured')
      expect(exhausted.error.message).not.toContain('cooling')
      expect(exhausted.slot).toMatchObject({ count: 2, tried: [0, 1] })
    } else {
      expect.unreachable('expected a quota failure')
    }
    expect(quota).toHaveBeenCalledTimes(2)

    const malformed = responder(() => new Response('not json at all'))
    const bad = await runGemini(options({ keys: 'k0,k1', keyIndex: 0, fetchImpl: malformed }))
    expect(bad.ok === false && bad.error.kind).toBe('malformed')
    expect(malformed).toHaveBeenCalledTimes(1)
  })

  it('explains that a single configured key cannot fail over', async () => {
    const quota = responder(() => new Response('quota exceeded', { status: 429 }))
    const result = await runGemini(options({ keys: 'k0', fetchImpl: quota }))
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.error.message).toContain(
      'Only one Gemini key is configured',
    )
  })

  it('tries a key again on the next request after it returned quota', async () => {
    const success = new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify(NOUN_ANSWER) }] } }],
      }),
    )
    const seen: string[] = []
    const fetchImpl = responder((_, init) => {
      const key = new Headers(init.headers).get('x-goog-api-key') ?? ''
      seen.push(key)
      if (key === 'k0') return new Response('quota exceeded', { status: 429 })
      return success.clone()
    })
    const call = () => runGemini(options({ keys: 'k0,k1', keyIndex: 0, fetchImpl }))

    expect((await call()).ok).toBe(true)
    expect(seen).toEqual(['k0', 'k1'])

    seen.length = 0
    expect((await call()).ok).toBe(true)
    // No isolate-local cooldown: k0 is attempted again on the next request and
    // fails over afresh instead of being skipped for the rest of the minute.
    expect(seen).toEqual(['k0', 'k1'])
  })

  it('caps prefetch failover at two keys', async () => {
    const seen: string[] = []
    const quota = responder((url, init) => {
      if (String(url).includes('/models/gemini-3.5-flash-lite:')) {
        seen.push(new Headers(init.headers).get('x-goog-api-key') ?? '')
      }
      return new Response('quota exceeded', { status: 429 })
    })
    const result = await runGemini(
      options({
        keys: 'k0,k1,k2',
        task: 'persian_batch',
        keyIndex: 0,
        params: { words: ['anfangen'], contexts: ['Ich fange morgen an'] },
        fetchImpl: quota,
      }),
    )
    expect(result.ok).toBe(false)
    expect(seen).toEqual(['k0', 'k1'])
    expect(result.ok === false && result.slot).toMatchObject({ count: 3, tried: [0, 1] })
  })

  it('keeps prefetch capped at two keys without blocking later batches', async () => {
    const liteKeys: string[] = []
    const quota = responder((url, init) => {
      if (String(url).includes('/models/gemini-3.5-flash-lite:')) {
        liteKeys.push(new Headers(init.headers).get('x-goog-api-key') ?? '')
      }
      return new Response('quota exceeded', { status: 429 })
    })
    const keys = 'k0,k1,k2,k3,k4'
    const prefetch = (keyIndex: number) =>
      runGemini(
        options({
          keys,
          task: 'persian_batch',
          keyIndex,
          params: { words: ['anfangen'], contexts: ['Ich fange morgen an'] },
          fetchImpl: quota,
        }),
      )

    expect((await prefetch(0)).ok).toBe(false)
    expect(liteKeys).toEqual(['k0', 'k1'])

    liteKeys.length = 0
    expect((await prefetch(2)).ok).toBe(false)
    // Prefetch still uses at most two key attempts per batch.
    expect(liteKeys).toEqual(['k2', 'k3'])

    liteKeys.length = 0
    expect((await prefetch(4)).ok).toBe(false)
    // No key is blacklisted: the rotation wraps to k0 and tries it again.
    expect(liteKeys).toEqual(['k4', 'k0'])
  })

  it('does not spend the stable model on a failed prefetch batch', async () => {
    const calls: string[] = []
    const quota = responder((url) => {
      calls.push(String(url))
      return new Response('quota exceeded', { status: 429 })
    })
    const result = await runGemini(
      options({
        keys: 'k0,k1',
        task: 'persian_batch',
        keyIndex: 0,
        params: { words: ['anfangen'], contexts: ['Ich fange morgen an'] },
        fetchImpl: quota,
      }),
    )
    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(2)
    expect(calls.every((url) => url.includes('/models/gemini-3.5-flash-lite:'))).toBe(true)
  })

  it('keeps retrying selection keys after a quota failure instead of cooling them', async () => {
    const seen: string[] = []
    const quota = responder((_, init) => {
      seen.push(new Headers(init.headers).get('x-goog-api-key') ?? '')
      return new Response('quota exceeded', { status: 429 })
    })
    const call = (keyOffset: number) =>
      runGemini(
        options({
          keys: 'k0,k1',
          task: 'meaning_for_selection',
          keyOffset,
          params: { selection: 'anfangen', context: 'Ich fange morgen an' },
          fetchImpl: quota,
        }),
      )

    const first = await call(0)
    expect(first.ok).toBe(false)
    expect(seen).toEqual(['k0', 'k1'])
    if (first.ok === false) {
      expect(first.error.message).not.toContain('All 2 configured')
      expect(first.error.message).not.toContain('cooling')
      expect(first.slot?.tried).toEqual([0, 1])
    } else {
      expect.unreachable('expected a quota failure')
    }

    seen.length = 0
    const second = await call(0)
    expect(second.ok).toBe(false)
    // The next request starts its rotation fresh; keys that just returned quota
    // are attempted again instead of being remembered as cooling.
    expect(seen).toEqual(['k0', 'k1'])
    if (second.ok === false) {
      expect(second.slot?.tried).toEqual([0, 1])
    } else {
      expect.unreachable('expected a quota failure')
    }

    seen.length = 0
    expect((await call(1)).ok).toBe(false)
    expect(seen).toEqual(['k1', 'k0'])
  })

  it('walks the full rotation on every bulk request, even after quota failures', async () => {
    const quota = responder(() => new Response('quota exceeded', { status: 429 }))
    const call = () =>
      runGemini(
        options({
          keys: 'k0,k1',
          task: 'generate',
          keyIndex: 0,
          params: { words: ['Bahnhof'] },
          fetchImpl: quota,
        }),
      )

    await call()
    expect(quota).toHaveBeenCalledTimes(2)
    // No cross-request health: the next run tries the same keys again.
    await call()
    expect(quota).toHaveBeenCalledTimes(4)
  })

  it('sends the Persian bubble on the fast path: deterministic, low thinking, tiny budget', async () => {
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        persian: 'شروع کردن',
                        persianNote: null,
                        lemma: 'anfangen',
                        formNote: 'فعل جداشدنی',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        ),
    )
    const result = await runGemini(
      options({
        task: 'persian_only',
        params: {
          selection: 'anfangen',
          context: 'Ich fange morgen an',
          temperature: 0.9,
          thinkingLevel: 'high',
        },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(true)
    const [url, init] = fetchImpl.mock.calls[0]!
    const body = JSON.parse(String(init.body)) as {
      generationConfig: {
        temperature?: number
        thinkingConfig?: { thinkingLevel?: string }
        maxOutputTokens?: number
      }
    }
    // Library heat settings must not slow the instant bubble down.
    expect(String(url)).toContain('gemini-3.5-flash-lite')
    expect(body.generationConfig.temperature).toBe(0)
    expect(body.generationConfig.thinkingConfig).toMatchObject({ thinkingLevel: 'low' })
    // Thinking tokens share this cap: 400 could truncate the JSON mid-answer.
    expect(body.generationConfig.maxOutputTokens).toBe(1_024)
  })

  it('requests and parses form recognition on every instant tap', async () => {
    const answer = {
      persian: 'شروع کردن',
      persianNote: null,
      lemma: 'anfangen',
      formNote: 'فعل جداشدنی: fange … an',
    }
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }],
          }),
        ),
    )
    const result = await runGemini(
      options({
        task: 'persian_only',
        params: {
          selection: 'fange',
          context: 'Ich fange morgen an',
        },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(true)
    if (result.ok && 'lemma' in result.data) {
      expect(result.data.lemma).toBe('anfangen')
      expect(result.data.formNote).toBe('فعل جداشدنی: fange … an')
    } else {
      expect.unreachable('expected a Persian answer')
    }
    const [, init] = fetchImpl.mock.calls[0]!
    const body = JSON.parse(String(init.body)) as {
      systemInstruction: { parts: { text: string }[] }
      generationConfig: { responseSchema: { required?: string[] } }
    }
    expect(body.systemInstruction.parts[0]?.text).toBe(PERSIAN_ONLY_SYSTEM_PROMPT)
    expect(body.systemInstruction.parts[0]?.text).toContain(INSTANT_FORM_HINTS_RULE)
    // Gemini only enforces required keys; optional ones were silently dropped.
    expect(body.generationConfig.responseSchema.required).toEqual(
      expect.arrayContaining(['lemma', 'formNote']),
    )
  })

  it('rejects an instant answer that omits the recognition fields', async () => {
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }),
                    },
                  ],
                },
              },
            ],
          }),
        ),
    )
    const result = await runGemini(
      options({
        task: 'persian_only',
        params: { selection: 'anfangen', context: 'Ich fange morgen an' },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.error.kind).toBe('malformed')
  })

  it('parses form recognition from a prefetch batch', async () => {
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        items: [
                          {
                            selection: 'anfangen',
                            level: 'A2',
                            persian: 'شروع کردن',
                            persianNote: null,
                            lemma: 'anfangen',
                            formNote: 'فعل جداشدنی',
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        ),
    )
    const result = await runGemini(
      options({
        task: 'persian_batch',
        params: {
          words: ['anfangen'],
          contexts: ['Ich fange morgen an'],
        },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(true)
    if (result.ok && 'items' in result.data) {
      expect(result.data.items[0]).toMatchObject({
        lemma: 'anfangen',
        formNote: 'فعل جداشدنی',
      })
    } else {
      expect.unreachable('expected a Persian batch answer')
    }
    const [, init] = fetchImpl.mock.calls[0]!
    const body = JSON.parse(String(init.body)) as {
      systemInstruction: { parts: { text: string }[] }
      generationConfig: {
        responseSchema: {
          properties?: { items?: { items?: { required?: string[] } } }
        }
      }
    }
    expect(body.systemInstruction.parts[0]?.text).toContain(INSTANT_FORM_HINTS_RULE)
    expect(body.generationConfig.responseSchema.properties?.items?.items?.required).toEqual(
      expect.arrayContaining(['lemma', 'formNote']),
    )
  })

  it('uses an explicitly chosen bubble model instead of the lite default', async () => {
    const singleFetch = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        persian: 'شروع کردن',
                        persianNote: null,
                        lemma: 'anfangen',
                        formNote: 'فعل جداشدنی',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        ),
    )
    const done = await runGemini(
      options({
        task: 'persian_only',
        model: 'gemini-3.8-flash',
        params: { selection: 'anfangen', context: 'Ich fange morgen an' },
        fetchImpl: singleFetch,
      }),
    )
    expect(done.ok).toBe(true)
    expect(String(singleFetch.mock.calls[0]![0])).toContain('gemini-3.8-flash')
    expect(String(singleFetch.mock.calls[0]![0])).not.toContain('gemini-3.5-flash-lite')

    const batchFetch = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        items: [
                          {
                            selection: 'anfangen',
                            level: 'A2',
                            persian: 'شروع کردن',
                            persianNote: null,
                            lemma: 'anfangen',
                            formNote: 'فعل جداشدنی',
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        ),
    )
    const batch = await runGemini(
      options({
        task: 'persian_batch',
        model: 'gemini-3.8-flash',
        params: { words: ['anfangen'], contexts: ['Ich fange morgen an'] },
        fetchImpl: batchFetch,
      }),
    )
    expect(batch.ok).toBe(true)
    expect(String(batchFetch.mock.calls[0]![0])).toContain('gemini-3.8-flash')
    expect(String(batchFetch.mock.calls[0]![0])).not.toContain('gemini-3.5-flash-lite')
  })

  it('sends prefetch batches on the lite model with a larger, cool budget', async () => {
    const answer = {
      items: [
        {
          selection: 'anfangen',
          level: 'A2',
          persian: 'شروع کردن',
          persianNote: null,
          lemma: 'anfangen',
          formNote: 'فعل جداشدنی',
        },
        {
          selection: 'Bank',
          level: 'A2',
          persian: 'نیمکت',
          persianNote: null,
          lemma: 'Bank',
          formNote: null,
        },
      ],
    }
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }],
          }),
        ),
    )
    const result = await runGemini(
      options({
        task: 'persian_batch',
        params: {
          words: ['anfangen', 'Bank'],
          contexts: ['Ich fange morgen an', 'Ich sitze auf der Bank'],
          temperature: 0.9,
          thinkingLevel: 'high',
        },
        fetchImpl,
      }),
    )
    expect(result.ok && 'items' in result.data && result.data.items).toHaveLength(2)
    const [url, init] = fetchImpl.mock.calls[0]!
    const body = JSON.parse(String(init.body)) as {
      systemInstruction: { parts: { text: string }[] }
      contents: { parts: { text: string }[] }[]
      generationConfig: {
        temperature?: number
        thinkingConfig?: { thinkingLevel?: string }
        maxOutputTokens?: number
      }
    }
    expect(String(url)).toContain('gemini-3.5-flash-lite')
    expect(body.generationConfig.temperature).toBe(0)
    expect(body.generationConfig.thinkingConfig).toMatchObject({ thinkingLevel: 'low' })
    expect(body.generationConfig.maxOutputTokens).toBe(2000)
    expect(body.systemInstruction.parts[0]?.text).toContain('CEFR lexicographer')
    expect(body.contents[0]?.parts[0]?.text).toContain('1. anfangen — context: Ich fange morgen an')
  })

  it('fails over a quota error for a prefetch batch and keeps the batch order', async () => {
    const success = new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    items: [
                      {
                        selection: 'anfangen',
                        level: 'A2',
                        persian: 'شروع کردن',
                        persianNote: null,
                        lemma: 'anfangen',
                        formNote: 'فعل جداشدنی',
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
    )
    let calls = 0
    const seen: string[] = []
    const fetchImpl = responder((_, init) => {
      seen.push(new Headers(init.headers).get('x-goog-api-key') ?? '')
      calls += 1
      return calls === 1 ? new Response('quota exceeded', { status: 429 }) : success.clone()
    })
    const result = await runGemini(
      options({
        keys: 'k0,k1',
        task: 'persian_batch',
        keyIndex: 1,
        params: { words: ['anfangen'], contexts: ['Ich fange morgen an'] },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(true)
    expect(seen).toEqual(['k1', 'k0'])
  })

  it('walks every key for meaning_for_selection before reporting quota', async () => {
    const quota = responder(() => new Response('quota exceeded', { status: 429 }))
    const result = await runGemini(
      options({
        keys: 'k0,k1,k2',
        task: 'meaning_for_selection',
        params: { selection: 'anfangen', context: 'Ich fange morgen an' },
        fetchImpl: quota,
      }),
    )
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.error.kind).toBe('quota')
    expect(quota).toHaveBeenCalledTimes(3)
    if (result.ok === false && result.slot) {
      expect(result.slot.count).toBe(3)
      expect(result.slot.tried).toHaveLength(3)
    } else {
      expect.unreachable('expected a disclosed slot')
    }
  })

  it('keeps single-attempt behaviour for non-interactive unbatched tasks', async () => {
    const quota = responder(() => new Response('quota exceeded', { status: 429 }))
    const result = await runGemini(
      options({
        keys: 'k0,k1',
        task: 'generate',
        params: { words: ['Bahnhof'] },
        fetchImpl: quota,
      }),
    )
    expect(result.ok).toBe(false)
    expect(quota).toHaveBeenCalledTimes(1)
  })

  it('retries an overloaded model once on the stable fallback model', async () => {
    const answer = JSON.stringify({
      title: 'Umwelt im Alltag',
      level: 'B1',
      text: 'x'.repeat(120),
      questions: Array.from({ length: 5 }, () => ({
        question: 'Was steht im Text?',
        options: ['a', 'b', 'c', 'd'],
        answerIndex: 0,
        explanation: null,
      })),
    })
    const fetchImpl = responder((url) => {
      if (url.includes('/models/gemini-3.8-flash:')) {
        return new Response('unavailable', { status: 503 })
      }
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: answer }] } }] }),
      )
    })
    const result = await runGemini(
      options({
        model: 'gemini-3.8-flash',
        task: 'reading_text',
        params: { level: 'B1', theme: 'Umwelt' },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(true)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(String(fetchImpl.mock.calls[1]?.[0])).toContain('/models/gemini-3.5-flash:')
    const body = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body)) as {
      generationConfig: { thinkingConfig?: { thinkingLevel?: string } }
    }
    expect(body.generationConfig.thinkingConfig).toMatchObject({ thinkingLevel: 'low' })
  })

  it('salvages valid words and names the rejected positions', async () => {
    const mixed = {
      words: [
        NOUN_ANSWER.words[0],
        { lemma: 'Kaputt', type: 'noun', meanings: [] },
        { lemma: '', type: 'noun', meanings: [] },
      ],
    }
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(mixed) }] } }],
          }),
        ),
    )
    const result = await runGemini(options({ keys: 'k0', keyIndex: 0, fetchImpl }))
    expect(result.ok).toBe(true)
    if (result.ok && 'words' in result.data) {
      expect((result.data.words as AiWord[]).map((word) => word.lemma)).toEqual(['Bahnhof'])
      expect(result.invalid.map((entry) => entry.index)).toEqual([1, 2])
      expect(result.invalid[0]).toMatchObject({ lemma: 'Kaputt' })
      expect(typeof result.invalid[0]?.message).toBe('string')
    } else {
      expect.unreachable('expected a word answer')
    }
  })

  it('still reports malformed when no word validates', async () => {
    const bad = { words: [{ lemma: 'Bahnhof', type: 'noun', meanings: [] }] }
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(bad) }] } }],
          }),
        ),
    )
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok === false && result.error.message).toBe('The AI answer was malformed')
  })

  it('strips markdown fences around an otherwise valid answer', async () => {
    const fenced = `\`\`\`json\n${JSON.stringify(NOUN_ANSWER)}\n\`\`\``
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: fenced }] } }],
          }),
        ),
    )
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok).toBe(true)
    if (result.ok && 'words' in result.data) {
      expect((result.data.words as AiWord[])[0]?.lemma).toBe('Bahnhof')
    } else {
      expect.unreachable('expected a word answer')
    }
  })

  it('names truncation so the retry hint is actionable', async () => {
    const cutOff = `${JSON.stringify(NOUN_ANSWER).slice(0, 60)}…`
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: cutOff }] } }],
          }),
        ),
    )
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.kind).toBe('malformed')
      expect(result.error.message).toContain('cut off')
    }
  })

  it('treats a MAX_TOKENS instant answer as cut off, not malformed', async () => {
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: { parts: [{ text: '{"persian":"شروع' }] },
                finishReason: 'MAX_TOKENS',
              },
            ],
          }),
        ),
    )
    const result = await runGemini(
      options({
        task: 'persian_only',
        params: { selection: 'fange', context: 'Ich fange morgen an' },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.kind).toBe('malformed')
      expect(result.error.message).toBe('The AI answer was cut off. Retry the lookup.')
    }
  })

  it('treats a thinking-only MAX_TOKENS answer as cut off', async () => {
    // Thinking can consume the whole output budget before any JSON is written.
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [] }, finishReason: 'MAX_TOKENS' }],
          }),
        ),
    )
    const result = await runGemini(
      options({
        task: 'persian_only',
        params: { selection: 'fange', context: 'Ich fange morgen an' },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.kind).toBe('malformed')
      expect(result.error.message).toBe('The AI answer was cut off. Retry the lookup.')
    }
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
    const fetchImpl = responder(() => new Response(JSON.stringify(google), { status: 429 }))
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
    const fetchImpl = responder(() => new Response(JSON.stringify(google), { status: 503 }))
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
    const fetchImpl = responder(() => new Response(JSON.stringify(google), { status: 400 }))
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
    const fetchImpl = responder(() => new Response(JSON.stringify(google), { status: 400 }))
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
    const fetchImpl = responder(() => new Response(JSON.stringify(google), { status: 403 }))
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
    const fetchImpl = responder(() => new Response(JSON.stringify(google), { status: 400 }))
    const result = await runGemini(options({ fetchImpl }))
    expect(result.ok).toBe(false)
    if (result.ok === false) {
      expect(result.error.detail!.length).toBeLessThanOrEqual(300)
      const [url, init] = fetchImpl.mock.calls[0]!
      expect(String(url)).not.toContain('k-one')
      expect(JSON.stringify(init)).not.toContain(longMessage)
    }
  })

  it('sends the photo inline and validates extracted words', async () => {
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        words: [
                          {
                            word: 'sich für etwas interessieren',
                            context: 'Ich interessiere mich für Musik.',
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        ),
    )
    const result = await runGemini(
      options({
        task: 'extract_words',
        params: {
          marking: 'highlight',
          markingColor: 'yellow',
          image: { mimeType: 'image/jpeg', data: 'abc123' },
        },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(true)
    if (result.ok && 'words' in result.data) {
      expect(result.data.words).toEqual([
        { word: 'sich für etwas interessieren', context: 'Ich interessiere mich für Musik.' },
      ])
    } else {
      expect.unreachable('expected an extraction answer')
    }
    const [, init] = fetchImpl.mock.calls[0]!
    const body = JSON.parse(String(init.body)) as {
      contents: { parts: { text?: string; inlineData?: { mimeType: string; data: string } }[] }[]
      generationConfig: { responseSchema: { properties?: { words?: unknown } } }
    }
    expect(body.contents[0]?.parts[1]?.inlineData).toEqual({
      mimeType: 'image/jpeg',
      data: 'abc123',
    })
    expect(body.contents[0]?.parts[0]?.text).toContain('highlighted in yellow')
    expect(body.generationConfig.responseSchema.properties?.words).toBeDefined()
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
