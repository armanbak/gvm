import { beforeEach, describe, expect, it, vi } from 'vitest'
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
import {
  clearKeyHealth,
  pickKey,
  pickKeyForSlot,
  runGemini,
  splitKeys,
  type GeminiOptions,
} from './gemini'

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
  beforeEach(() => {
    clearKeyHealth()
  })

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

  it('starts a cold instant lookup on the slot named by its rotation offset', async () => {
    const success = () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }) }],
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
      [4, 'k1'],
    ] as const) {
      // A fresh isolate has no known-good key yet, so the browser offset picks
      // the first slot.
      clearKeyHealth()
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
    }
  })

  it('reuses the key that just answered on the next instant tap', async () => {
    const success = () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }) }],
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
    const call = (keyOffset: number) =>
      runGemini(
        options({
          keys: 'k0,k1,k2',
          task: 'persian_only',
          keyOffset,
          params: { selection: 'anfangen', context: 'Ich fange morgen an' },
          fetchImpl,
        }),
      )

    expect((await call(0)).ok).toBe(true)
    expect(seen).toEqual(['k0'])
    seen.length = 0
    // The next tap would rotate to k2, but k0 is known good and still healthy.
    expect((await call(2)).ok).toBe(true)
    expect(seen).toEqual(['k0'])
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

  it('reports quota with tried slots when every key is exhausted', async () => {
    const quota = responder(() => new Response('quota exceeded', { status: 429 }))
    const exhausted = await runGemini(options({ keys: 'k0,k1', keyIndex: 0, fetchImpl: quota }))
    expect(exhausted.ok).toBe(false)
    expect(exhausted.ok === false && exhausted.error.kind).toBe('quota')
    expect(exhausted.ok === false && exhausted.error.message).toContain(
      'All 2 configured Gemini keys hit their limit',
    )
    expect(quota).toHaveBeenCalledTimes(2)
    expect(exhausted.ok === false && exhausted.slot).toMatchObject({ count: 2, tried: [0, 1] })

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

  it('rests a quota-limited key, skips it next time, and restores it after the cooldown', async () => {
    vi.useFakeTimers()
    try {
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
      // k0 is cooling: the next batch starts directly on k1.
      expect(seen).toEqual(['k1'])

      await vi.advanceTimersByTimeAsync(61_000)
      seen.length = 0
      expect((await call()).ok).toBe(true)
      expect(seen).toEqual(['k0', 'k1'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not start an instant bubble on a cooling key', async () => {
    const success = new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }) }],
            },
          },
        ],
      }),
    )
    const seen: string[] = []
    const fetchImpl = responder((_, init) => {
      const key = new Headers(init.headers).get('x-goog-api-key') ?? ''
      seen.push(key)
      if (key === 'k0') return new Response('quota exceeded', { status: 429 })
      return success.clone()
    })
    const call = () =>
      runGemini(
        options({
          keys: 'k0,k1',
          task: 'persian_only',
          keyOffset: 0,
          params: { selection: 'anfangen', context: 'Ich fange morgen an' },
          fetchImpl,
        }),
      )

    expect((await call()).ok).toBe(true)
    expect(seen).toEqual(['k0', 'k1'])

    seen.length = 0
    expect((await call()).ok).toBe(true)
    // k0 answered quota on the lite model, so the next tap starts on k1.
    expect(seen).toEqual(['k1'])
  })

  it('skips a cooling key for the rest of the tap and restores it after cooldown', async () => {
    vi.useFakeTimers()
    try {
      const success = () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }) }],
                },
              },
            ],
          }),
        )
      let phase = 1
      const liteSeen: string[] = []
      const fetchImpl = responder((url, init) => {
        const key = new Headers(init.headers).get('x-goog-api-key') ?? ''
        if (String(url).includes('/models/gemini-3.5-flash-lite:')) liteSeen.push(key)
        if (phase === 1) {
          if (key === 'k0') return new Response('quota exceeded', { status: 429 })
          return success()
        }
        if (phase === 2) return new Response('quota exceeded', { status: 429 })
        // The preferred key and its neighbour fail again after their cooldowns,
        // so the tap must move on and reach the previously cooling k0.
        if (key === 'k1' || key === 'k2') {
          return new Response('quota exceeded', { status: 429 })
        }
        return success()
      })
      const call = () =>
        runGemini(
          options({
            keys: 'k0,k1,k2',
            task: 'persian_only',
            keyOffset: 0,
            params: { selection: 'anfangen', context: 'Ich fange morgen an' },
            fetchImpl,
          }),
        )

      expect((await call()).ok).toBe(true)
      expect(liteSeen).toEqual(['k0', 'k1'])

      phase = 2
      liteSeen.length = 0
      const second = await call()
      expect(second.ok).toBe(false)
      // k0 is cooling: the tap tries the other healthy keys and never cycles
      // back onto it before failing; only the stable fallback may use it.
      expect(liteSeen).toEqual(['k1', 'k2'])
      if (second.ok === false) {
        expect(second.error.message).not.toContain('All 3 configured Gemini keys')
        expect(second.slot?.tried).toEqual([1, 2])
      }

      phase = 3
      await vi.advanceTimersByTimeAsync(61_000)
      liteSeen.length = 0
      expect((await call()).ok).toBe(true)
      // The cooldown expired, so the tap can fall back past the preferred key
      // and reach k0 again.
      expect(liteSeen).toEqual(['k1', 'k2', 'k0'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps quota cooldowns per model so another model can still use the key', async () => {
    const success = new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify(NOUN_ANSWER) }] } }],
      }),
    )
    const seen: string[] = []
    const fetchImpl = responder((url, init) => {
      const key = new Headers(init.headers).get('x-goog-api-key') ?? ''
      seen.push(key)
      if (String(url).includes('/models/gemini-3.5-flash-lite:') && key === 'k0') {
        return new Response('quota exceeded', { status: 429 })
      }
      return success.clone()
    })

    const lite = await runGemini(
      options({ keys: 'k0,k1', model: 'gemini-3.5-flash-lite', keyIndex: 0, fetchImpl }),
    )
    expect(lite.ok).toBe(true)
    expect(seen).toEqual(['k0', 'k1'])

    seen.length = 0
    const stronger = await runGemini(
      options({ keys: 'k0,k1', model: 'gemini-3.8-flash', keyIndex: 0, fetchImpl }),
    )
    expect(stronger.ok).toBe(true)
    expect(stronger.ok && stronger.model).toBe('gemini-3.8-flash')
    expect(seen).toEqual(['k0'])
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
    // Cooling keys are skipped while a healthy one remains; no circuit is
    // allowed to stop background warming completely.
    expect(liteKeys).toEqual(['k4'])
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

  it('retries an exhausted instant lookup on the stable fallback model', async () => {
    const success = new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }) }],
            },
          },
        ],
      }),
    )
    const seen: string[] = []
    const fetchImpl = responder((url) => {
      seen.push(String(url))
      if (String(url).includes('/models/gemini-3.5-flash-lite:')) {
        return new Response('quota exceeded', { status: 429 })
      }
      return success.clone()
    })
    const result = await runGemini(
      options({
        keys: 'k0',
        task: 'persian_only',
        params: { selection: 'anfangen', context: 'Ich fange morgen an' },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(true)
    expect(result.ok && result.model).toBe('gemini-3.5-flash')
    expect(seen).toHaveLength(2)
    expect(seen[1]).toContain('/models/gemini-3.5-flash:')
  })

  it('walks the stable ring to find the key Add with AI can use', async () => {
    const success = new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }) }],
            },
          },
        ],
      }),
    )
    const stableKeys: string[] = []
    const fetchImpl = responder((url, init) => {
      if (String(url).includes('/models/gemini-3.5-flash-lite:')) {
        return new Response('quota exceeded', { status: 429 })
      }
      const key = new Headers(init.headers).get('x-goog-api-key') ?? ''
      stableKeys.push(key)
      // Mirror production: the lite ring is exhausted, and the first stable
      // keys do not answer either. Only a later key still has quota.
      return stableKeys.length < 3 ? new Response('quota exceeded', { status: 429 }) : success.clone()
    })
    const result = await runGemini(
      options({
        keys: 'k0,k1,k2',
        task: 'persian_only',
        keyOffset: 0,
        params: { selection: 'anfangen', context: 'Ich fange morgen an' },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(true)
    expect(result.ok && result.model).toBe('gemini-3.5-flash')
    expect(new Set(stableKeys)).toEqual(new Set(['k0', 'k1', 'k2']))
  })

  it('reaches a working key near the end of a full stable ring', async () => {
    const keys = Array.from({ length: 17 }, (_, index) => `k${index}`)
    const success = new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }) }],
            },
          },
        ],
      }),
    )
    const stableKeys: string[] = []
    const fetchImpl = responder((url, init) => {
      if (String(url).includes('/models/gemini-3.5-flash-lite:')) {
        return new Response('quota exceeded', { status: 429 })
      }
      const key = new Headers(init.headers).get('x-goog-api-key') ?? ''
      stableKeys.push(key)
      // Every stable key before the last one is also cooling; only the last
      // one still answers, like the one Add with AI eventually reaches.
      return key === 'k16' ? success.clone() : new Response('quota exceeded', { status: 429 })
    })
    const result = await runGemini(
      options({
        keys: keys.join(','),
        task: 'persian_only',
        keyOffset: 0,
        params: { selection: 'anfangen', context: 'Ich fange morgen an' },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(true)
    expect(result.ok && result.model).toBe('gemini-3.5-flash')
    expect(stableKeys).toContain('k16')
  })

  it('fails the Persian bubble over to the next keys on quota', async () => {
    const success = new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }) }],
            },
          },
        ],
      }),
    )
    const seen: string[] = []
    let calls = 0
    const fetchImpl = responder((_, init) => {
      const key = new Headers(init.headers).get('x-goog-api-key') ?? ''
      seen.push(key)
      calls += 1
      // Fail whichever key is tried first, so the failover path is exercised
      // regardless of the random start slot.
      if (calls === 1) return new Response('quota exceeded', { status: 429 })
      return success.clone()
    })
    const result = await runGemini(
      options({
        keys: 'k0,k1',
        task: 'persian_only',
        params: { selection: 'anfangen', context: 'Ich fange morgen an' },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(true)
    expect(seen).toHaveLength(2)
    expect(new Set(seen)).toEqual(new Set(['k0', 'k1']))
    if (result.ok && 'persian' in result.data) {
      expect(result.data.persian).toBe('شروع کردن')
      expect(result.slot.count).toBe(2)
      expect([...result.slot.tried].sort()).toEqual([0, 1])
      expect(result.slot.index).toBe(result.slot.tried[result.slot.tried.length - 1])
    } else {
      expect.unreachable('expected a Persian answer')
    }
  })

  it('hedges a slow Persian lookup with the next key', async () => {
    vi.useFakeTimers()
    try {
      const success = new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }) }],
              },
            },
          ],
        }),
      )
      let calls = 0
      const fetchImpl = responder(() => {
        calls += 1
        // The first key hangs; only the hedge can answer this tap.
        if (calls === 1) return new Promise<Response>(() => {})
        return success.clone()
      })
      const pending = runGemini(
        options({
          keys: 'k0,k1',
          task: 'persian_only',
          params: { selection: 'anfangen', context: 'Ich fange morgen an' },
          fetchImpl,
        }),
      )
      await vi.advanceTimersByTimeAsync(2_000)
      const result = await pending
      expect(result.ok).toBe(true)
      expect(fetchImpl).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps at most one hedge in flight on a slow instant lookup', async () => {
    vi.useFakeTimers()
    try {
      const seen: string[] = []
      const fetchImpl = responder((_, init) => {
        const key = new Headers(init.headers).get('x-goog-api-key') ?? ''
        seen.push(key)
        if (seen.length === 1) {
          return new Promise<Response>((resolve) => {
            setTimeout(
              () =>
                resolve(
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
                                }),
                              },
                            ],
                          },
                        },
                      ],
                    }),
                  ),
                ),
              2_100,
            )
          })
        }
        // The hedge is aborted as soon as the first answer lands.
        return new Promise<Response>(() => {})
      })
      const keys = Array.from({ length: 17 }, (_, index) => `k${index}`).join(',')
      const pending = runGemini(
        options({
          keys,
          task: 'persian_only',
          keyOffset: 0,
          params: { selection: 'anfangen', context: 'Ich fange morgen an' },
          fetchImpl,
        }),
      )
      await vi.advanceTimersByTimeAsync(2_100)
      const result = await pending
      expect(result.ok).toBe(true)
      // Only the original attempt and the single hedge reach Gemini while
      // both are still in flight; fast failures are what walk the ring.
      expect(seen).toHaveLength(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps advancing after a fast failure when the hedge is slow', async () => {
    vi.useFakeTimers()
    try {
      const success = new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }) }],
              },
            },
          ],
        }),
      )
      const seen: string[] = []
      const fetchImpl = responder((url, init) => {
        const key = new Headers(init.headers).get('x-goog-api-key') ?? ''
        seen.push(key)
        if (key === 'k0') return new Response('quota exceeded', { status: 429 })
        if (key === 'k1') return new Promise<Response>(() => {})
        return String(url).includes('gemini-3.5-flash-lite:')
          ? success.clone()
          : new Response('quota exceeded', { status: 429 })
      })
      const pending = runGemini(
        options({
          keys: 'k0,k1,k2',
          task: 'persian_only',
          keyOffset: 0,
          params: { selection: 'anfangen', context: 'Ich fange morgen an' },
          fetchImpl,
        }),
      )
      // The first key rejects at once; the hedge stalls. The tap must still
      // reach k2 instead of waiting out the budget and blaming the key ring.
      await vi.advanceTimersByTimeAsync(4_500)
      const result = await pending
      expect(result.ok).toBe(true)
      if (result.ok) expect(result.model).toBe('gemini-3.5-flash-lite')
      expect(seen).toEqual(['k0', 'k1', 'k2'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('hands a stalled instant lookup to the stable fallback on a fixed budget', async () => {
    vi.useFakeTimers()
    try {
      const seen: string[] = []
      const fetchImpl = responder((url, init) => {
        seen.push(String(url))
        return new Promise<Response>((_, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          )
        })
      })
      const pending = runGemini(
        options({
          keys: 'k0,k1,k2',
          task: 'persian_only',
          keyOffset: 0,
          params: { selection: 'anfangen', context: 'Ich fange morgen an' },
          fetchImpl,
        }),
      )
      // The lite budget closes at four seconds, then the stable fallback gets
      // its own shorter clock instead of restarting the full timeout. Its hedge
      // puts a second stable key in flight before that clock closes too.
      await vi.advanceTimersByTimeAsync(4_000)
      await vi.advanceTimersByTimeAsync(4_000)
      const result = await pending
      expect(result.ok).toBe(false)
      expect(result.ok === false && result.error.kind).toBe('timeout')
      // Two lite attempts, then the stable fallback keeps refilling its freed
      // slot until its own clock closes; never more than two are in flight.
      expect(seen.filter((url) => url.includes('/models/gemini-3.5-flash-lite:'))).toHaveLength(2)
      expect(seen.slice(2).every((url) => url.includes('/models/gemini-3.5-flash:'))).toBe(true)
      expect(seen.length).toBeGreaterThanOrEqual(4)
    } finally {
      vi.useRealTimers()
    }
  })

  it('probes one cooling key per tap instead of re-walking the whole ring', async () => {
    vi.useFakeTimers()
    try {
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
      expect(seen).toHaveLength(2)
      if (first.ok === false) {
        expect(first.error.message).toContain('All 2 configured Gemini keys')
      } else {
        expect.unreachable('expected a quota failure')
      }

      seen.length = 0
      const second = await call(0)
      expect(second.ok).toBe(false)
      // Every key is cooling: one probe is enough to report the cooldown, and
      // the next tap must not fan out across the ring again.
      expect(seen).toEqual(['k0'])
      if (second.ok === false) {
        expect(second.error.message).toContain('Every configured Gemini key is cooling')
        expect(second.error.retryAfterSeconds ?? 0).toBeGreaterThan(0)
        expect(second.slot?.tried).toEqual([0])
      } else {
        expect.unreachable('expected a quota failure')
      }

      seen.length = 0
      expect((await call(1)).ok).toBe(false)
      // The next tap probes the next cooling key, so none becomes unreachable.
      expect(seen).toEqual(['k1'])

      await vi.advanceTimersByTimeAsync(61_000)
      seen.length = 0
      expect((await call(0)).ok).toBe(false)
      // After the cooldown both keys are healthy again and are tried in order.
      expect(seen).toEqual(['k0', 'k1'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps walking the rotation for batched work when every key is cooling', async () => {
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
    // Bulk work has no next tap to recover on, so it still walks the ring
    // instead of collapsing to a single cooling probe.
    await call()
    expect(quota).toHaveBeenCalledTimes(4)
  })

  it('caps an instant tap at three healthy keys and never claims the whole ring', async () => {
    const attempts: { model: string; key: string }[] = []
    const allQuota = responder((url, init) => {
      const model = String(url).includes('/models/gemini-3.5-flash-lite:')
        ? 'gemini-3.5-flash-lite'
        : 'gemini-3.5-flash'
      attempts.push({
        model,
        key: new Headers(init.headers).get('x-goog-api-key') ?? '',
      })
      return new Response('quota exceeded', { status: 429 })
    })
    const keys = Array.from({ length: 17 }, (_, index) => `k${index}`).join(',')
    const result = await runGemini(
      options({
        keys,
        task: 'persian_only',
        keyOffset: 0,
        params: { selection: 'anfangen', context: 'Ich fange morgen an' },
        fetchImpl: allQuota,
      }),
    )
    expect(result.ok).toBe(false)
    const lite = attempts.filter((attempt) => attempt.model === 'gemini-3.5-flash-lite')
    // One tap probes the first three healthy keys, not all seventeen. The rest
    // stay in rotation for the next tap instead of being hammered at once.
    expect(lite.map((attempt) => attempt.key)).toEqual(['k0', 'k1', 'k2'])
    // The fallback walks the stable ring once, because Add with AI proves the
    // working key can sit anywhere in it. All stable keys are cooling after
    // this tap, so a later tap collapses back to one probe.
    const stable = attempts.filter((attempt) => attempt.model === 'gemini-3.5-flash')
    expect(new Set(stable.map((attempt) => attempt.key))).toEqual(
      new Set(Array.from({ length: 17 }, (_, i) => `k${i}`)),
    )
    if (result.ok === false) {
      expect(result.error.message).not.toContain('All 17 configured Gemini keys')
      expect(result.error.message).toContain('Usage limit reached for this key/model')
      expect(result.slot?.tried).toEqual([0, 1, 2])
    } else {
      expect.unreachable('expected a quota failure')
    }

    // Every stable key is cooling now, so the next tap must not replay the
    // whole stable ring again: the lite probes stay capped and the fallback
    // collapses to a single probe.
    attempts.length = 0
    const next = await runGemini(
      options({
        keys,
        task: 'persian_only',
        keyOffset: 3,
        params: { selection: 'anfangen', context: 'Ich fange morgen an' },
        fetchImpl: allQuota,
      }),
    )
    expect(attempts.filter((attempt) => attempt.model === 'gemini-3.5-flash-lite')).toHaveLength(3)
    expect(attempts.filter((attempt) => attempt.model === 'gemini-3.5-flash')).toHaveLength(1)
    expect(next.ok).toBe(false)
    if (next.ok === false) {
      // The original lite error stays truthful; the stable fallback only
      // contributes attempts, not its cooling message.
      expect(next.error.message).toContain('Usage limit reached')
    }
  })

  it('keeps walking healthy keys after earlier failures instead of reusing or blocking them', async () => {
    const success = new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }) }],
            },
          },
        ],
      }),
    )
    const liteKeys: string[] = []
    const fetchImpl = responder((url, init) => {
      const key = new Headers(init.headers).get('x-goog-api-key') ?? ''
      if (!String(url).includes('/models/gemini-3.5-flash-lite:')) {
        return new Response('quota exceeded', { status: 429 })
      }
      liteKeys.push(key)
      // The first two slots are exhausted; the rest of the ring is healthy.
      return key === 'k0' || key === 'k1'
        ? new Response('quota exceeded', { status: 429 })
        : success.clone()
    })
    const keys = Array.from({ length: 17 }, (_, index) => `k${index}`).join(',')
    const result = await runGemini(
      options({
        keys,
        task: 'persian_only',
        keyOffset: 0,
        params: { selection: 'anfangen', context: 'Ich fange morgen an' },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(true)
    // The tap reaches the first healthy project inside its three-key cap.
    expect(liteKeys).toEqual(['k0', 'k1', 'k2'])
    if (result.ok) expect(result.slot.tried).toEqual([0, 1, 2])
  })

  it('keeps every configured key reachable across taps without a single-tap burst', async () => {
    const liteKeys: string[] = []
    const fetchImpl = responder((url, init) => {
      if (String(url).includes('/models/gemini-3.5-flash-lite:')) {
        liteKeys.push(new Headers(init.headers).get('x-goog-api-key') ?? '')
      }
      return new Response('quota exceeded', { status: 429 })
    })
    const keys = Array.from({ length: 17 }, (_, index) => `k${index}`).join(',')
    const call = (keyOffset: number) =>
      runGemini(
        options({
          keys,
          task: 'persian_only',
          keyOffset,
          params: { selection: 'anfangen', context: 'Ich fange morgen an' },
          fetchImpl,
        }),
      )

    for (const offset of [0, 3, 6, 9, 12, 15]) {
      expect((await call(offset)).ok).toBe(false)
    }
    // Six taps touch all seventeen keys exactly once. No key is permanently
    // blocked, and no single tap fans out across the whole ring.
    expect(liteKeys).toEqual(Array.from({ length: 17 }, (_, index) => `k${index}`))
  })

  it('prefers the key that most recently answered, including one used by Add with AI', async () => {
    const success = () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }) }],
              },
            },
          ],
        }),
      )
    const liteKeys: string[] = []
    const fetchImpl = responder((url, init) => {
      if (!String(url).includes('/models/gemini-3.5-flash-lite:')) {
        return new Response('quota exceeded', { status: 429 })
      }
      const key = new Headers(init.headers).get('x-goog-api-key') ?? ''
      liteKeys.push(key)
      // k1 is exhausted; every other key answers.
      return key === 'k1' ? new Response('quota exceeded', { status: 429 }) : success()
    })
    const keys = 'k0,k1,k2,k3,k4'

    // Make k1 cooling; k2 answers and becomes the known-good key.
    expect(
      (
        await runGemini(
          options({
            keys,
            task: 'persian_only',
            keyOffset: 1,
            params: { selection: 'anfangen', context: 'Ich fange morgen an' },
            fetchImpl,
          }),
        )
      ).ok,
    ).toBe(true)
    expect(liteKeys).toEqual(['k1', 'k2'])

    // Add with AI then succeeds on k0. That success is remembered for the
    // instant path too.
    const bulkFetch = responder(() => {
      liteKeys.push('k0')
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(NOUN_ANSWER) }] } }],
        }),
      )
    })
    liteKeys.length = 0
    expect((await runGemini(options({ keys, keyIndex: 0, fetchImpl: bulkFetch }))).ok).toBe(true)
    expect(liteKeys).toEqual(['k0'])

    // The next tap starts on k0 despite its own rotating offset naming k4. It
    // never lands on another bad project first.
    liteKeys.length = 0
    expect(
      (
        await runGemini(
          options({
            keys,
            task: 'persian_only',
            keyOffset: 4,
            params: { selection: 'anfangen', context: 'Ich fange morgen an' },
            fetchImpl,
          }),
        )
      ).ok,
    ).toBe(true)
    expect(liteKeys).toEqual(['k0'])
  })

  it('retries the Persian bubble immediately on a server error', async () => {
    const success = new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }) }],
            },
          },
        ],
      }),
    )
    let calls = 0
    const fetchImpl = responder(() => {
      calls += 1
      if (calls === 1) return new Response('temporarily unavailable', { status: 503 })
      return success.clone()
    })
    const result = await runGemini(
      options({
        keys: 'k0,k1',
        task: 'persian_only',
        params: { selection: 'anfangen', context: 'Ich fange morgen an' },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(true)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('sends the Persian bubble on the fast path: deterministic, low thinking, tiny budget', async () => {
    const fetchImpl = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }) }],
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
    expect(body.generationConfig.maxOutputTokens).toBe(400)
  })

  it('requests and parses base-form hints only when enabled', async () => {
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
          formHints: true,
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
    }
    expect(body.systemInstruction.parts[0]?.text).toContain(INSTANT_FORM_HINTS_RULE)
    expect(body.systemInstruction.parts[0]?.text).not.toBe(PERSIAN_ONLY_SYSTEM_PROMPT)
  })

  it('keeps the instant prompt plain when base-form hints are off', async () => {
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
                        lemma: null,
                        formNote: null,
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
          formHints: false,
        },
        fetchImpl,
      }),
    )
    expect(result.ok).toBe(true)
    const [, init] = fetchImpl.mock.calls[0]!
    const body = JSON.parse(String(init.body)) as {
      systemInstruction: { parts: { text: string }[] }
    }
    expect(body.systemInstruction.parts[0]?.text).toBe(PERSIAN_ONLY_SYSTEM_PROMPT)
    expect(body.systemInstruction.parts[0]?.text).not.toContain('WORD FORM HINTS')
  })

  it('parses base-form hints from a prefetch batch', async () => {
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
          formHints: true,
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
    }
    expect(body.systemInstruction.parts[0]?.text).toContain(INSTANT_FORM_HINTS_RULE)
  })

  it('uses an explicitly chosen bubble model instead of the lite default', async () => {
    const singleFetch = responder(
      () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify({ persian: 'شروع کردن', persianNote: null }) }],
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
        { selection: 'anfangen', level: 'A2', persian: 'شروع کردن', persianNote: null },
        { selection: 'Bank', level: 'A2', persian: 'نیمکت', persianNote: null },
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
