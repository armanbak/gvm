import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { getDb } from '../src/repositories/db'
import { getCachedCaptions, saveCaptions } from '../src/repositories/captions'
import type { WorkerEnv } from '../src/types'
import { get, signUp } from './helpers'

const TRACK = { lang: 'de', kind: 'manual' as const, cues: [{ start: 1.36, end: 3.04, text: 'Hallo Welt' }] }

/** The test runtime only binds DB: cast the partial env for repository access. */
function testDb() {
  return getDb(env as unknown as WorkerEnv)
}

describe('captions routes', () => {
  it('rejects anonymous callers', async () => {
    expect((await get('/api/captions/dQw4w9WgXcQ')).status).toBe(401)
  })

  it('rejects malformed ids without touching the network', async () => {
    const cookie = await signUp('CaptionsGuard')
    expect((await get('/api/captions/!!!not-an-id!!!', cookie)).status).toBe(400)
    expect((await get('/api/captions/playlist/short', cookie)).status).toBe(400)
  })

  it('serves cached captions without fetching', async () => {
    const cookie = await signUp('CaptionsCached')
    const db = testDb()
    await saveCaptions(db, 'dQw4w9WgXcQ', 'Cache Test', TRACK)

    const response = await get('/api/captions/dQw4w9WgXcQ', cookie)
    expect(response.status).toBe(200)
    const body = (await response.json()) as {
      videoId: string
      title: string
      track: typeof TRACK
      cached: boolean
    }
    expect(body.videoId).toBe('dQw4w9WgXcQ')
    expect(body.title).toBe('Cache Test')
    expect(body.track.cues).toHaveLength(1)
    expect(body.cached).toBe(true)
  })
})

describe('captions repository', () => {
  it('round-trips one video and misses unknown ones', async () => {
    const db = testDb()
    expect(await getCachedCaptions(db, 'zzzzzzzzzzz')).toBeNull()
    await saveCaptions(db, 'aaaaaaaaaaa', 'Repo Test', TRACK)
    const cached = await getCachedCaptions(db, 'aaaaaaaaaaa')
    expect(cached?.title).toBe('Repo Test')
    expect(cached?.track.cues[0]?.text).toBe('Hallo Welt')
    // Re-saving replaces the row instead of doubling it.
    await saveCaptions(db, 'aaaaaaaaaaa', 'Repo Test 2', TRACK)
    expect((await getCachedCaptions(db, 'aaaaaaaaaaa'))?.title).toBe('Repo Test 2')
  })
})
