import { describe, expect, it, vi } from 'vitest'
import { estimateCefrLevel, searchGutenbergCatalog } from './gutendex'

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('Gutendex catalogue search', () => {
  it('maps German books, keeps curated levels and estimates the rest', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(
        response({
          results: [
            {
              id: 7500,
              title: 'Heidis Lehr- und Wanderjahre',
              subjects: ['Orphans -- Fiction'],
              authors: [{ name: 'Johanna Spyri' }],
            },
            {
              id: 999,
              title: 'Kinderlieder',
              subjects: ['Children -- Songs'],
              bookshelves: ['Children’s Literature'],
              authors: [{ name: 'Anon' }],
            },
          ],
        }),
      ),
    ) as unknown as typeof fetch

    const hits = await searchGutenbergCatalog('kinder', fetchImpl)
    expect(hits).toHaveLength(2)
    expect(hits[0]).toMatchObject({ gutenbergId: 7500, level: 'B1', levelEstimated: false })
    expect(hits[1]).toMatchObject({ level: 'A2', levelEstimated: true })
    expect(fetchImpl).toHaveBeenCalledOnce()
    const url = String((fetchImpl as unknown as { mock: { calls: string[][] } }).mock.calls[0]![0])
    expect(url).toContain('languages=de')
    expect(url).toContain('search=kinder')
  })

  it('nudges philosophy higher than an adventure story', () => {
    expect(estimateCefrLevel(['Philosophie'], 'Also sprach Zarathustra')).toBe('C1')
    expect(estimateCefrLevel(['Abenteuer'], 'Tom Sawyer')).toBe('B1')
  })

  it('fails when the mirror is unavailable', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(response({}, 503))) as unknown as typeof fetch
    await expect(searchGutenbergCatalog('heidi', fetchImpl)).rejects.toThrow('503')
  })
})
