import { describe, expect, it } from 'vitest'
import { del, get, json, post, signUp } from './helpers'

const READING = {
  title: 'Ein Tag am See',
  level: 'B1',
  text: 'Am Morgen fuhren wir mit dem Fahrrad an den See. Das Wasser war still und der Himmel klar. Wir blieben bis zum Abend und aßen Brot mit Käse.',
  questions: [
    {
      question: 'Womit fuhren sie?',
      options: ['Auto', 'Fahrrad', 'Zug', 'Bus'],
      answerIndex: 1,
      explanation: null,
    },
    {
      question: 'Wie war das Wasser?',
      options: ['still', 'warm', 'dreckig', 'tief'],
      answerIndex: 0,
      explanation: null,
    },
    {
      question: 'Was aßen sie?',
      options: ['Suppe', 'Fisch', 'Brot mit Käse', 'Obst'],
      answerIndex: 2,
      explanation: null,
    },
  ],
}

describe('saved reading texts', () => {
  it('rejects unauthenticated access', async () => {
    expect((await get('/api/reading-texts')).status).toBe(401)
  })

  it('saves a text with its own section and removes both on delete', async () => {
    const cookie = await signUp('Leserin')

    const response = await post(
      '/api/reading-texts',
      { reading: READING, topic: 'See' },
      { cookie },
    )
    expect(response.status).toBe(201)
    const created = await json<{
      saved: { id: string; title: string; topic: string; sectionId: string }
    }>(response)
    expect(created.saved.title).toBe(READING.title)
    expect(created.saved.topic).toBe('See')
    expect(created.saved.sectionId).toBeTruthy()

    const sections = await get('/api/sections', cookie).then((r) =>
      json<{ sections: { id: string; name: string }[] }>(r),
    )
    expect(sections.sections).toContainEqual(
      expect.objectContaining({ id: created.saved.sectionId, name: READING.title }),
    )

    const listed = await get('/api/reading-texts', cookie).then((r) =>
      json<{ saved: { id: string }[] }>(r),
    )
    expect(listed.saved.map((entry) => entry.id)).toContain(created.saved.id)

    const removed = await del(`/api/reading-texts/${created.saved.id}`, undefined, { cookie })
    expect(removed.status).toBe(200)

    const after = await get('/api/reading-texts', cookie).then((r) =>
      json<{ saved: { id: string }[] }>(r),
    )
    expect(after.saved).toHaveLength(0)

    const sectionsAfter = await get('/api/sections', cookie).then((r) =>
      json<{ sections: { id: string }[] }>(r),
    )
    expect(sectionsAfter.sections.map((section) => section.id)).not.toContain(
      created.saved.sectionId,
    )
  })

  it('keeps saved texts private to their owner', async () => {
    const owner = await signUp('Eigentümer')
    const other = await signUp('Andere')

    const response = await post('/api/reading-texts', { reading: READING }, { cookie: owner })
    const created = await json<{ saved: { id: string } }>(response)

    expect((await get(`/api/reading-texts/${created.saved.id}`, other)).status).toBe(404)
    expect(
      (await del(`/api/reading-texts/${created.saved.id}`, undefined, { cookie: other })).status,
    ).toBe(404)
  })
})
