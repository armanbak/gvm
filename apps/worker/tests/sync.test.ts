import { describe, expect, it } from 'vitest'
import {
  JSON_HEADERS,
  createCategory,
  createSection,
  createWord,
  del,
  get,
  json,
  post,
  put,
  sampleWord,
  signUp,
} from './helpers'

interface SyncBody {
  cursor: number
  reset: boolean
  applied: number
  skipped: number
  changes: Record<string, Record<string, unknown>[]>
}

async function nativeToken(cookie: string): Promise<{ userId: string; token: string }> {
  const me = await json<{ user: { id: string } }>(await get('/api/me', cookie))
  const response = await post(
    `/api/users/${me.user.id}/login`,
    {},
    { headers: { ...JSON_HEADERS, 'x-native-auth': '1' } },
  )
  const body = await json<{ token: string }>(response)
  return { userId: me.user.id, token: body.token }
}

function sync(token: string, body: Record<string, unknown>): Promise<Response> {
  return post('/api/sync', body, {
    headers: { ...JSON_HEADERS, Authorization: `Bearer ${token}` },
  })
}

function stamp(offsetMs = 0): string {
  return new Date(Date.now() + offsetMs).toISOString()
}

describe('native sync', () => {
  it('returns a full snapshot over a bearer token', async () => {
    const cookie = await signUp('Sync Snapshot')
    const category = await createCategory(cookie, 'Alltag', 'teal')
    const section = await createSection(cookie, category.id, 'Zuhause')
    const word = await createWord(cookie, sampleWord('Haus'), [section.id], [category.id])
    const { token } = await nativeToken(cookie)

    const response = await sync(token, { deviceId: 'phone-1', since: 0 })
    expect(response.status).toBe(200)
    const body = await json<SyncBody>(response)
    expect(body.reset).toBe(true)
    expect(body.cursor).toBeGreaterThan(0)
    expect(body.changes.categories?.some((row) => row.id === category.id)).toBe(true)
    expect(body.changes.sections?.some((row) => row.id === section.id)).toBe(true)
    expect(body.changes.words?.some((row) => row.id === word.id)).toBe(true)
    expect(
      body.changes.section_words?.some(
        (row) => row.section_id === section.id && row.word_id === word.id,
      ),
    ).toBe(true)
    expect(
      body.changes.category_words?.some(
        (row) => row.category_id === category.id && row.word_id === word.id,
      ),
    ).toBe(true)
    expect(body.changes.meanings?.some((row) => row.word_id === word.id)).toBe(true)
    expect(body.changes.examples?.length).toBeGreaterThan(0)
  })

  it('applies last-write-wins with the device id as a tiebreak', async () => {
    const cookie = await signUp('Sync LWW')
    const category = await createCategory(cookie, 'Original', 'slate')
    const { token } = await nativeToken(cookie)
    const first = await json<SyncBody>(
      await sync(token, { deviceId: 'phone-a', since: 0 }),
    )

    const future = stamp(60_000)
    const update = {
      id: category.id,
      name: 'From phone',
      color: 'slate',
      sort_order: 0,
      created_at: future,
      updated_at: future,
    }
    const applied = await json<SyncBody>(
      await sync(token, { deviceId: 'phone-a', since: first.cursor, push: { categories: [update] } }),
    )
    expect(applied.applied).toBe(1)

    const categories = await json<{ categories: { id: string; name: string }[] }>(
      await get('/api/categories', cookie),
    )
    expect(categories.categories.find((row) => row.id === category.id)?.name).toBe('From phone')

    const older = await json<SyncBody>(
      await sync(token, {
        deviceId: 'phone-b',
        since: applied.cursor,
        push: { categories: [{ ...update, name: 'Too old', updated_at: stamp(-60_000) }] },
      }),
    )
    expect(older.skipped).toBe(1)
    const unchanged = await json<{ categories: { id: string; name: string }[] }>(
      await get('/api/categories', cookie),
    )
    expect(unchanged.categories.find((row) => row.id === category.id)?.name).toBe('From phone')

    // Equal timestamps: the lexicographically larger device id wins.
    const tie = await json<SyncBody>(
      await sync(token, {
        deviceId: 'phone-z',
        since: older.cursor,
        push: { categories: [{ ...update, name: 'Tie winner' }] },
      }),
    )
    expect(tie.applied).toBe(1)
    const tied = await json<{ categories: { id: string; name: string }[] }>(
      await get('/api/categories', cookie),
    )
    expect(tied.categories.find((row) => row.id === category.id)?.name).toBe('Tie winner')
  })

  it('streams web writes and tombstones through the change feed', async () => {
    const cookie = await signUp('Sync Web Feed')
    const category = await createCategory(cookie, 'Web edits', 'clay')
    const section = await createSection(cookie, category.id, 'Inside')
    const { token } = await nativeToken(cookie)
    const first = await json<SyncBody>(
      await sync(token, { deviceId: 'phone-feed', since: 0 }),
    )

    await put(`/api/categories/${category.id}`, { name: 'Renamed on web' }, { cookie })
    const afterUpdate = await json<SyncBody>(
      await sync(token, { deviceId: 'phone-feed', since: first.cursor }),
    )
    expect(
      afterUpdate.changes.categories?.some(
        (row) => row.id === category.id && row.name === 'Renamed on web',
      ),
    ).toBe(true)

    await del(`/api/sections/${section.id}`, undefined, { cookie })
    const afterDelete = await json<SyncBody>(
      await sync(token, { deviceId: 'phone-feed', since: afterUpdate.cursor }),
    )
    const tombstone = afterDelete.changes.sections?.find((row) => row.id === section.id)
    expect(tombstone).toBeTruthy()
    expect(tombstone?.deleted_at).toBeTruthy()

    // Deleting a category cascades its sections; both tombstones must travel.
    const parent = await createCategory(cookie, 'Cascade', 'sage')
    const child = await createSection(cookie, parent.id, 'Child')
    const beforeCascade = await json<SyncBody>(
      await sync(token, { deviceId: 'phone-feed', since: afterDelete.cursor }),
    )
    await del(`/api/categories/${parent.id}`, undefined, { cookie })
    const afterCascade = await json<SyncBody>(
      await sync(token, { deviceId: 'phone-feed', since: beforeCascade.cursor }),
    )
    expect(
      afterCascade.changes.categories?.some(
        (row) => row.id === parent.id && row.deleted_at != null,
      ),
    ).toBe(true)
    expect(
      afterCascade.changes.sections?.some(
        (row) => row.id === child.id && row.deleted_at != null,
      ),
    ).toBe(true)
  })

  it('replaces the server library when asked', async () => {
    const cookie = await signUp('Sync Replace')
    await createCategory(cookie, 'Old one', 'rose')
    const { token } = await nativeToken(cookie)

    const id = '01REPLACECATEGORY0000000001'
    const now = stamp()
    const response = await sync(token, {
      deviceId: 'phone-replace',
      since: 0,
      replace: true,
      push: {
        categories: [
          {
            id,
            name: 'Only this',
            color: 'indigo',
            sort_order: 0,
            created_at: now,
            updated_at: now,
          },
        ],
      },
    })
    expect(response.status).toBe(200)
    const categories = await json<{ categories: { id: string; name: string }[] }>(
      await get('/api/categories', cookie),
    )
    expect(categories.categories).toHaveLength(1)
    expect(categories.categories[0]?.id).toBe(id)
  })

  it('force-applies every chunk of one replace run', async () => {
    const cookie = await signUp('Sync Replace Chunks')
    await createCategory(cookie, 'Server old', 'rose')
    const { token } = await nativeToken(cookie)
    await sync(token, { deviceId: 'phone-r', since: 0 })

    // Older than the row the wipe just tombstoned: replace must still win.
    const past = stamp(-120_000)
    const firstId = '01REPLACECHUNK0000000000001'
    const secondId = '01REPLACECHUNK0000000000002'
    const replaceId = 'replace-run-1'
    const row = (id: string, name: string) => ({
      id,
      name,
      color: 'indigo',
      sort_order: 0,
      created_at: past,
      updated_at: past,
    })

    const first = await json<SyncBody>(
      await sync(token, {
        deviceId: 'phone-r',
        since: 0,
        replace: true,
        replaceId,
        push: { categories: [row(firstId, 'First chunk')] },
      }),
    )
    expect(first.applied).toBe(1)

    // The same run: the second chunk must not wipe the first one again.
    const second = await json<SyncBody>(
      await sync(token, {
        deviceId: 'phone-r',
        since: first.cursor,
        replace: true,
        replaceId,
        push: { categories: [row(secondId, 'Second chunk')] },
      }),
    )
    expect(second.applied).toBe(1)

    const categories = await json<{ categories: { id: string }[] }>(
      await get('/api/categories', cookie),
    )
    expect(categories.categories.map((entry) => entry.id).sort()).toEqual(
      [firstId, secondId].sort(),
    )
  })

  it('never lets a device overwrite a row owned by another profile', async () => {
    const owner = await signUp('Sync Owner')
    const word = await createWord(owner, sampleWord('Besitz'))
    const attacker = await signUp('Sync Attacker')
    const { token } = await nativeToken(attacker)

    const now = stamp(60_000)
    const response = await json<SyncBody>(
      await sync(token, {
        deviceId: 'phone-evil',
        since: 0,
        push: {
          words: [
            {
              id: word.id,
              type: 'noun',
              lemma: 'Hijacked',
              is_important: 0,
              known_status: 'unknown',
              cefr_level: 'A1',
              notes: null,
              details_json: '{}',
              created_at: now,
              updated_at: now,
            },
          ],
        },
      }),
    )
    expect(response.skipped).toBe(1)

    const stored = await json<{ word: { lemma: string } }>(
      await get(`/api/words/${word.id}`, owner),
    )
    expect(stored.word.lemma).toBe('Besitz')
  })

  it('accepts a pushed word tombstone and keeps search in step', async () => {
    const cookie = await signUp('Sync Word Delete')
    const word = await createWord(cookie, sampleWord('Bahnhof'))
    const { token } = await nativeToken(cookie)
    const first = await json<SyncBody>(
      await sync(token, { deviceId: 'phone-del', since: 0 }),
    )

    const deletedAt = stamp(30_000)
    const response = await sync(token, {
      deviceId: 'phone-del',
      since: first.cursor,
      push: {
        words: [
          {
            id: word.id,
            updated_at: deletedAt,
            deleted_at: deletedAt,
          },
        ],
      },
    })
    expect(response.status).toBe(200)
    const after = await json<{ words: { id: string }[] }>(await get('/api/words', cookie))
    expect(after.words.some((row) => row.id === word.id)).toBe(false)
    const search = await json<{ words: { id: string }[] }>(
      await get('/api/words?q=Bahnhof', cookie),
    )
    expect(search.words.some((row) => row.id === word.id)).toBe(false)
  })
})
