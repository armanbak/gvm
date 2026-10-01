import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'

const NOW = '2026-01-01T00:00:00.000Z'

interface Row {
  id: string
  lemma: string
}

/**
 * The API now strips the article before it ever reaches the database, so the
 * rows are written straight into D1 to prove the migration itself rewrites what
 * earlier versions already stored.
 */
describe('migration 0002 strip noun articles', () => {
  it('rewrites stored noun lemmas and leaves every other word alone', async () => {
    await env.DB.prepare(
      "INSERT INTO users (id, name, created_at, updated_at) VALUES ('u1', 'Migrator', ?, ?)",
    )
      .bind(NOW, NOW)
      .run()

    const rows: { id: string; type: string; lemma: string }[] = [
      { id: 'n1', type: 'noun', lemma: 'der Tisch' },
      { id: 'n2', type: 'noun', lemma: 'die Tasche' },
      { id: 'n3', type: 'noun', lemma: 'DAS Kind' },
      { id: 'n4', type: 'noun', lemma: 'das' },
      { id: 'v1', type: 'verb', lemma: 'der' },
      { id: 'v2', type: 'verb', lemma: 'gehen' },
    ]
    for (const row of rows) {
      await env.DB.prepare(
        'INSERT INTO words (id, user_id, type, lemma, details_json, created_at, updated_at)' +
          " VALUES (?, 'u1', ?, ?, '{}', ?, ?)",
      )
        .bind(row.id, row.type, row.lemma, NOW, NOW)
        .run()
    }

    const migration = env.MIGRATIONS.find((entry) => entry.name.startsWith('0002_'))
    expect(migration).toBeDefined()
    await env.DB.batch(migration!.queries.map((query) => env.DB.prepare(query)))

    const stored = await env.DB.prepare('SELECT id, lemma FROM words ORDER BY id').all<Row>()
    expect(Object.fromEntries(stored.results.map((row) => [row.id, row.lemma]))).toEqual({
      n1: 'Tisch',
      n2: 'Tasche',
      n3: 'Kind',
      n4: 'das',
      v1: 'der',
      v2: 'gehen',
    })
  })
})
