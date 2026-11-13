import { describe, expect, it } from 'vitest'
import { json, post, signUp } from './helpers'

/** Each test gets its own address so the AI rate limiter cannot cross-talk. */
function aiHeaders(ip: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'X-Requested-With': 'wortschatz',
    'CF-Connecting-IP': ip,
  }
}

describe('POST /api/ai', () => {
  it('requires a signed-in profile', async () => {
    const response = await post(
      '/api/ai',
      { task: 'generate', words: ['Haus'] },
      {
        headers: aiHeaders('10.0.0.1'),
      },
    )
    expect(response.status).toBe(401)
  })

  it('rejects a mutating request without the CSRF header', async () => {
    const cookie = await signUp('ai-csrf')
    const response = await post(
      '/api/ai',
      { task: 'generate', words: ['Haus'] },
      {
        cookie,
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.2' },
      },
    )
    expect(response.status).toBe(403)
  })

  it('explains which field is missing', async () => {
    const cookie = await signUp('ai-validation')
    const response = await post(
      '/api/ai',
      { task: 'generate', words: [] },
      {
        cookie,
        headers: aiHeaders('10.0.0.3'),
      },
    )
    expect(response.status).toBe(400)
    const body = await json<{ error: string; issues?: { path: string; message: string }[] }>(
      response,
    )
    expect(body.issues?.[0]?.path).toBe('words')
  })

  it('requires a text or a photo for a review', async () => {
    const cookie = await signUp('ai-review-validation')
    const response = await post(
      '/api/ai',
      { task: 'review_text', targetLevel: 'B1' },
      {
        cookie,
        headers: aiHeaders('10.0.0.6'),
      },
    )
    expect(response.status).toBe(400)
    const body = await json<{ error: string; issues?: { path: string; message: string }[] }>(
      response,
    )
    expect(body.issues?.[0]?.path).toBe('text')
  })

  it('requires at least two words to compare', async () => {
    const cookie = await signUp('ai-compare-validation')
    const response = await post(
      '/api/ai',
      { task: 'compare_words', words: ['gehen'] },
      { cookie, headers: aiHeaders('10.0.0.61') },
    )
    expect(response.status).toBe(400)
    const body = await json<{ issues?: { path: string; message: string }[] }>(response)
    expect(body.issues?.[0]?.path).toBe('words')
  })

  it('requires a photo for word extraction', async () => {
    const cookie = await signUp('ai-extract-validation')
    const response = await post(
      '/api/ai',
      { task: 'extract_words', marking: 'all' },
      { cookie, headers: aiHeaders('10.0.0.62') },
    )
    expect(response.status).toBe(400)
    const body = await json<{ issues?: { path: string; message: string }[] }>(response)
    expect(body.issues?.[0]?.path).toBe('image')
  })

  it('accepts a reading level that no exam offers', async () => {
    const cookie = await signUp('ai-reading-level')
    for (const readingLevel of ['A1', 'C2']) {
      const response = await post(
        '/api/ai',
        { task: 'reading_text', readingLevel },
        { cookie, headers: aiHeaders(`10.0.1.${readingLevel === 'A1' ? 1 : 2}`) },
      )
      // Validation passed; the test runtime has no Gemini key, so the route
      // stops at the "no keys configured" error instead of a 400.
      expect(response.status).toBe(502)
    }
  })

  it('rejects an oversized review body before parsing it', async () => {
    const cookie = await signUp('ai-too-large')
    const response = await post(
      '/api/ai',
      { task: 'review_text', text: 'x'.repeat(4_500_001), targetLevel: 'B1' },
      {
        cookie,
        headers: aiHeaders('10.0.0.7'),
      },
    )
    expect(response.status).toBe(413)
    const body = await json<{ error: string; code: string }>(response)
    expect(body.code).toBe('too_large')
  })

  it('requires a recording for speaking practice', async () => {
    const cookie = await signUp('ai-speech-validation')
    const response = await post(
      '/api/ai',
      { task: 'speak_review', speechMode: 'presentation' },
      { cookie, headers: aiHeaders('10.0.0.63') },
    )
    expect(response.status).toBe(400)
    const body = await json<{ issues?: { path: string }[] }>(response)
    expect(body.issues?.[0]?.path).toBe('audio')
  })

  it('requires the target sentence for a read-aloud check', async () => {
    const cookie = await signUp('ai-speech-target')
    const response = await post(
      '/api/ai',
      {
        task: 'speak_review',
        speechMode: 'pronunciation',
        audio: { mimeType: 'audio/webm', data: 'aGVsbG8=' },
      },
      { cookie, headers: aiHeaders('10.0.0.64') },
    )
    expect(response.status).toBe(400)
    const body = await json<{ issues?: { path: string }[] }>(response)
    expect(body.issues?.[0]?.path).toBe('speechTarget')
  })

  it('validates a prefetch batch before touching Gemini', async () => {
    const cookie = await signUp('ai-prefetch-validation')
    const ragged = await post(
      '/api/ai',
      {
        task: 'persian_batch',
        words: ['Haus', 'Baum'],
        contexts: ['Only one.'],
      },
      {
        cookie,
        headers: aiHeaders('10.0.0.8'),
      },
    )
    expect(ragged.status).toBe(400)
    const body = await json<{ issues?: { path: string }[] }>(ragged)
    expect(body.issues?.[0]?.path).toBe('contexts')
  })

  it('accepts a prefetch batch even when the interactive bucket is full', async () => {
    const cookie = await signUp('ai-prefetch-bucket')
    const headers = aiHeaders('10.0.0.9')
    let throttled = false
    for (let index = 0; index < 35; index += 1) {
      const response = await post(
        '/api/ai',
        { task: 'generate', words: ['Haus'] },
        { cookie, headers },
      )
      if (response.status === 429) {
        throttled = true
        break
      }
    }
    expect(throttled).toBe(true)
    const batch = await post(
      '/api/ai',
      {
        task: 'persian_batch',
        words: ['Haus'],
        contexts: ['Das Haus ist groß.'],
      },
      { cookie, headers },
    )
    // The prefetch bucket still has room; with no keys configured it reaches
    // Gemini and reports that instead of a rate limit.
    expect(batch.status).toBe(502)
    const body = await json<{ code: string }>(batch)
    expect(body.code).toBe('no_keys')
  })

  it('reports that no Gemini key is configured rather than crashing', async () => {
    const cookie = await signUp('ai-nokeys')
    const response = await post(
      '/api/ai',
      { task: 'generate', words: ['Haus'] },
      {
        cookie,
        headers: aiHeaders('10.0.0.4'),
      },
    )
    expect(response.status).toBe(502)
    const body = await json<{ error: string; code: string }>(response)
    expect(body.code).toBe('no_keys')
    expect(body.error).toBe('No Gemini API keys are configured on the server.')
  })

  it('throttles a runaway caller with a readable message and wait time', async () => {
    const cookie = await signUp('ai-throttle')
    let throttled: Response | null = null
    for (let i = 0; i < 35 && !throttled; i += 1) {
      const response = await post(
        '/api/ai',
        { task: 'generate', words: ['Haus'] },
        {
          cookie,
          headers: aiHeaders('10.0.0.5'),
        },
      )
      if (response.status === 429) throttled = response
    }
    expect(throttled).not.toBeNull()
    const body = await json<{ error: string; code: string; retryAfterSeconds?: number }>(throttled!)
    expect(body.code).toBe('rate_limited')
    expect(body.error).toBe('Too many AI requests in a row. Please wait a moment and try again.')
    expect(body.retryAfterSeconds).toBeGreaterThan(0)
  })
})
