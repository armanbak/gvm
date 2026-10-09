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

  it('rejects an oversized review body before parsing it', async () => {
    const cookie = await signUp('ai-too-large')
    const response = await post(
      '/api/ai',
      { task: 'review_text', text: 'x'.repeat(3_000_001), targetLevel: 'B1' },
      {
        cookie,
        headers: aiHeaders('10.0.0.7'),
      },
    )
    expect(response.status).toBe(413)
    const body = await json<{ error: string; code: string }>(response)
    expect(body.code).toBe('too_large')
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
