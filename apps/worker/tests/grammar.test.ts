import { describe, expect, it } from 'vitest'
import { del, get, json, post, signUp } from './helpers'

function sampleExplanation(topic = 'Passiv im Präsens') {
  return {
    title: topic,
    level: 'B1',
    explanationSimple: 'Die Handlung ist wichtig, nicht die Person.',
    formation: ['werden + Partizip II'],
    usage: ['Man nennt die Person nicht.'],
    examples: [
      { de: 'Das Brot wird gebacken.', note: null },
      { de: 'Die Mails werden gelesen.', note: null },
    ],
    compare: [],
    pitfalls: [],
    quiz: [],
  }
}

describe('saved grammar explanations', () => {
  it('rejects unauthenticated access', async () => {
    expect((await get('/api/grammar')).status).toBe(401)
  })

  it('saves, lists and deletes an explanation', async () => {
    const cookie = await signUp('Grammatik-Fan')

    const saved = await post(
      '/api/grammar',
      { topic: 'Passiv im Präsens', level: 'B1', explanation: sampleExplanation() },
      { cookie },
    )
    expect(saved.status).toBe(201)
    const created = await json<{ entry: { id: string; topic: string } }>(saved)
    expect(created.entry.topic).toBe('Passiv im Präsens')

    const listed = await get('/api/grammar', cookie)
    expect(listed.status).toBe(200)
    const body = await json<{ entries: { id: string }[] }>(listed)
    expect(body.entries).toHaveLength(1)

    const removed = await del(`/api/grammar/${created.entry.id}`, undefined, { cookie })
    expect(removed.status).toBe(200)

    const again = await json<{ entries: unknown[] }>(await get('/api/grammar', cookie))
    expect(again.entries).toHaveLength(0)
  })

  it('keeps one user from reading another user’s entry', async () => {
    const first = await signUp('Erste-Lernerin')
    const saved = await post(
      '/api/grammar',
      { topic: 'Konjunktiv II', level: 'B2', explanation: sampleExplanation('Konjunktiv II') },
      { cookie: first },
    )
    const { entry } = await json<{ entry: { id: string } }>(saved)

    const second = await signUp('Zweite-Lernerin')
    expect((await get(`/api/grammar/${entry.id}`, second)).status).toBe(404)
    expect((await del(`/api/grammar/${entry.id}`, undefined, { cookie: second })).status).toBe(
      404,
    )
  })

  it('validates the save payload', async () => {
    const cookie = await signUp('Dritte-Lernerin')
    expect(
      (await post('/api/grammar', { topic: '', level: 'B1', explanation: sampleExplanation() }, { cookie }))
        .status,
    ).toBe(400)
  })
})
