import { describe, expect, it } from 'vitest'
import { del, get, json, post, signUp } from './helpers'

function sampleGuide() {
  return {
    title: 'Goethe B1 — typische Themen',
    provider: 'goethe',
    level: 'B1',
    intro: 'Übungsthemen für die Vorbereitung.',
    disclaimer: 'Diese Themen sind Übungsmaterial, keine offizielle Prüfungsliste.',
    themes: [
      {
        title: 'Arbeit und Beruf',
        titleFa: 'کار و شغل',
        summaryDe: 'Bewerbung, Arbeitszeiten und Kollegen.',
        summaryFa: 'درخواست کار، ساعات کاری و همکاران.',
        whyItMatters: 'Das Thema erscheint in vielen Prüfungsteilen.',
        subtopics: ['Bewerbung', 'Homeoffice'],
        typicalTasks: [
          { module: 'lesen', task: 'Eine Anzeige verstehen.', tip: 'Schlüsselwörter markieren.' },
        ],
        keyVocabulary: [{ de: 'die Bewerbung', fa: 'درخواست کار' }],
        redemittel: [{ de: 'Ich bewerbe mich um …', fa: 'برای … درخواست می‌دهم.' }],
      },
    ],
  }
}

function samplePack() {
  return {
    provider: 'goethe',
    level: 'B1',
    theme: 'Arbeit und Beruf',
    intro: 'Acht Übungsfragen.',
    questions: [
      {
        kind: 'single-choice',
        module: 'lesen',
        question: 'Was passt?',
        options: ['die Bewerbung', 'der Bewerbung', 'dem Bewerbung', 'des Bewerbung'],
        answer: 'die Bewerbung',
        answerIndex: 0,
        explanation: 'Die Bewerbung ist feminin.',
        modelAnswer: null,
        tip: null,
      },
    ],
  }
}

describe('exam preparation', () => {
  it('rejects unauthenticated access', async () => {
    expect((await get('/api/exams/guides')).status).toBe(401)
    expect((await get('/api/exams/packs')).status).toBe(401)
  })

  it('saves, lists and deletes a guide and its pack', async () => {
    const cookie = await signUp('Prüfling')

    const saved = await post('/api/exams/guides', { guide: sampleGuide() }, { cookie })
    expect(saved.status).toBe(201)
    const { guide } = await json<{ guide: { id: string; title: string } }>(saved)

    const listed = await json<{ guides: { id: string }[] }>(
      await get('/api/exams/guides', cookie),
    )
    expect(listed.guides).toHaveLength(1)

    const savedPack = await post(
      '/api/exams/packs',
      { guideId: guide.id, pack: samplePack() },
      { cookie },
    )
    expect(savedPack.status).toBe(201)
    const { pack } = await json<{ pack: { id: string; theme: string } }>(savedPack)
    expect(pack.theme).toBe('Arbeit und Beruf')

    const packs = await json<{ packs: { id: string }[] }>(await get('/api/exams/packs', cookie))
    expect(packs.packs).toHaveLength(1)

    expect((await del(`/api/exams/packs/${pack.id}`, undefined, { cookie })).status).toBe(200)
    expect((await del(`/api/exams/guides/${guide.id}`, undefined, { cookie })).status).toBe(200)
  })

  it('keeps one user from reading another user’s guide', async () => {
    const owner = await signUp('Erste Prüfling')
    const saved = await post('/api/exams/guides', { guide: sampleGuide() }, { cookie: owner })
    const { guide } = await json<{ guide: { id: string } }>(saved)

    const stranger = await signUp('Zweite Prüfling')
    expect((await get(`/api/exams/guides/${guide.id}`, stranger)).status).toBe(404)
    expect(
      (
        await post(
          '/api/exams/packs',
          { guideId: guide.id, pack: samplePack() },
          { cookie: stranger },
        )
      ).status,
    ).toBe(404)
  })

  it('validates the saved payload', async () => {
    const cookie = await signUp('Dritte Prüfling')
    expect((await post('/api/exams/guides', { guide: { title: '' } }, { cookie })).status).toBe(400)
  })
})
