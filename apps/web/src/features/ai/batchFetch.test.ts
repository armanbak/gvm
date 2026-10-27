import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiRequest, AiWord } from '@wortschatz/shared'
import { runBatches } from './batchFetch'

const WORD = (lemma: string): AiWord => ({
  lemma,
  type: 'noun',
  cefrLevel: 'A1',
  details: {
    article: 'der',
    plural: `${lemma}e`,
    mainVerb: null,
    praeteritum: null,
    partizipPerfekt: null,
    auxiliary: null,
    isReflexive: null,
    reflexiveCase: null,
    isSeparable: null,
    comparative: null,
    superlative: null,
    opposite: null,
    register: null,
    usageNote: null,
  },
  meanings: [
    {
      isMain: true,
      persian: 'تست',
      persianNote: null,
      germanExplanation: 'Ein Testwort.',
      preposition: null,
      prepositionCase: null,
      similarWords: [],
      examples: [{ de: 'Das ist ein Test.' }, { de: 'Noch ein Test.' }],
    },
  ],
  contextMeaning: null,
  contextNote: null,
  needsReview: false,
  reviewNote: null,
})

type Send = (request: AiRequest) => Promise<{
  words: AiWord[]
  invalid?: { index: number; lemma: string | null; message: string }[]
  slot?: { index: number; count: number; tried: number[] }
}>

function quotaError(retryAfterSeconds?: number) {
  return {
    status: 429,
    data: {
      error: 'Too many AI requests in a row. Please wait a moment and try again.',
      code: 'rate_limited',
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    },
  }
}

beforeEach(() => {
  vi.useFakeTimers()
})

describe('runBatches', () => {
  it('sends consecutive batches with one shared run offset', async () => {
    const seen: { batchIndex?: number; keyOffset?: number }[] = []
    const send: Send = async (request) => {
      seen.push({ batchIndex: request.batchIndex, keyOffset: request.keyOffset })
      return { words: (request.words ?? []).map(WORD) }
    }
    const queue = Array.from({ length: 12 }, (_, i) => `wort${i + 1}`)
    const outcome = await runBatches({ queue, send })
    expect(outcome.found).toHaveLength(12)
    expect(outcome.missed).toEqual([])
    expect(outcome.failures).toEqual([])
    expect(seen.map((call) => call.batchIndex)).toEqual([0, 1, 2])
    expect(seen[0]?.keyOffset).toBe(seen[1]?.keyOffset)
    expect(seen[1]?.keyOffset).toBe(seen[2]?.keyOffset)
    expect(typeof seen[0]?.keyOffset).toBe('number')
  })

  it('records invalid entries with batch positions instead of failing', async () => {
    const send: Send = async () => ({
      words: [WORD('Haus')],
      invalid: [{ index: 1, lemma: 'Kaputt', message: 'A noun needs an article (der/die/das).' }],
    })
    const outcome = await runBatches({ queue: ['Haus', 'Kaputt'], send })
    expect(outcome.found.map((word) => word.lemma)).toEqual(['Haus'])
    expect(outcome.invalid).toMatchObject([{ batchIndex: 0, index: 1, lemma: 'Kaputt' }])
  })

  it('notes disclosed multi-key failovers', async () => {
    const send: Send = async () => ({
      words: [WORD('Haus')],
      slot: { index: 1, count: 2, tried: [0, 1] },
    })
    const outcome = await runBatches({ queue: ['Haus'], send })
    expect(outcome.notices).toHaveLength(1)
    expect(outcome.notices[0]).toContain('key 2 of 2')
  })

  it('waits visibly on our rate limit, then records the failure past the cap', async () => {
    let calls = 0
    const waits: (number | null)[] = []
    const send: Send = async () => {
      calls += 1
      throw quotaError(30)
    }
    const pending = runBatches({
      queue: ['Haus'],
      send,
      onProgress: (_done, _total, wait) => {
        waits.push(wait)
      },
    })
    await vi.advanceTimersByTimeAsync(3 * 30 * 1000 + 5000)
    const outcome = await pending
    // 1 initial + 3 visible waits, then the batch is recorded as missed.
    expect(calls).toBe(4)
    expect(outcome.failures).toHaveLength(1)
    expect(outcome.missed).toEqual(['Haus'])
    expect(waits.filter((wait) => wait !== null)).not.toHaveLength(0)
  })

  it('fails Google quota fast without waiting', async () => {
    let calls = 0
    const send: Send = async () => {
      calls += 1
      throw {
        status: 429,
        data: { error: 'Usage limit reached.', code: 'quota', retryAfterSeconds: 32 },
      }
    }
    const outcome = await runBatches({ queue: ['Haus'], send })
    expect(calls).toBe(1)
    expect(outcome.failures).toHaveLength(1)
  })

  it('lets callers build context-carrying requests per batch', async () => {
    const seen: AiRequest[] = []
    const send: Send = async (request) => {
      seen.push(request)
      return { words: (request.words ?? []).map(WORD) }
    }
    const outcome = await runBatches({
      queue: ['anfangen', 'Bank'],
      batchSize: 1,
      model: 'gemini-3.8-flash',
      send,
      makeRequest: (batch, index, batchCount, keyOffset, model) => ({
        task: 'generate',
        model,
        words: batch,
        contexts: batch.map((word) => `Satz zu ${word}`),
        batchIndex: index,
        batchCount,
        keyOffset,
      }),
    })
    expect(outcome.found).toHaveLength(2)
    expect(seen).toHaveLength(2)
    expect(seen[0]).toMatchObject({
      task: 'generate',
      words: ['anfangen'],
      contexts: ['Satz zu anfangen'],
      model: 'gemini-3.8-flash',
      batchIndex: 0,
      batchCount: 2,
    })
    expect(seen[1]).toMatchObject({ words: ['Bank'], contexts: ['Satz zu Bank'] })
    expect(seen[0]?.keyOffset).toBe(seen[1]?.keyOffset)
  })
})
