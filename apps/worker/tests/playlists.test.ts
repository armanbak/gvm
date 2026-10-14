import { describe, expect, it } from 'vitest'
import { del, get, json, post, signUp } from './helpers'

interface SavedPlaylist {
  id: string
  playlistId: string
  title: string
  groupId: string | null
}

describe('saved playlists', () => {
  it('saves a playlist with a fresh group and imports selected videos', async () => {
    const cookie = await signUp('PlaylistSave')
    const saved = await json<{ playlist: SavedPlaylist }>(
      await post(
        '/api/playlists',
        { playlistId: 'PL12345678901234567890123456789012', title: 'Deutschkurs' },
        { cookie },
      ),
    )
    expect(saved.playlist.playlistId).toBe('PL12345678901234567890123456789012')
    expect(saved.playlist.title).toBe('Deutschkurs')
    expect(saved.playlist.groupId).toBeTruthy()

    const listed = await json<{ playlists: SavedPlaylist[] }>(await get('/api/playlists', cookie))
    expect(listed.playlists).toHaveLength(1)

    const imported = await json<{ added: number; skipped: number }>(
      await post(
        `/api/playlists/${saved.playlist.id}/import`,
        {
          groupId: saved.playlist.groupId,
          videos: [
            { videoId: 'dQw4w9WgXcQ', title: 'Eins' },
            { videoId: 'aaaaaaaaaaa', title: 'Zwei' },
          ],
        },
        { cookie },
      ),
    )
    expect(imported).toEqual({ added: 2, skipped: 0 })

    // Re-importing the same videos skips them instead of failing.
    const again = await json<{ added: number; skipped: number }>(
      await post(
        `/api/playlists/${saved.playlist.id}/import`,
        { groupId: saved.playlist.groupId, videos: [{ videoId: 'dQw4w9WgXcQ', title: 'Eins' }] },
        { cookie },
      ),
    )
    expect(again).toEqual({ added: 0, skipped: 1 })

    const library = await json<{ groups: { id: string; videos: { videoId: string }[] }[] }>(
      await get('/api/videos/library', cookie),
    )
    const group = library.groups.find((g) => g.id === saved.playlist.groupId)
    expect(group?.videos.map((v) => v.videoId).sort()).toEqual(['aaaaaaaaaaa', 'dQw4w9WgXcQ'])

    // Deleting the saved ref keeps the imported videos.
    expect((await del(`/api/playlists/${saved.playlist.id}`, undefined, { cookie })).status).toBe(200)
    const after = await json<{ playlists: SavedPlaylist[] }>(await get('/api/playlists', cookie))
    expect(after.playlists).toEqual([])
    const kept = await json<{ groups: { videos: unknown[] }[] }>(
      await get('/api/videos/library', cookie),
    )
    expect(kept.groups.flatMap((g) => g.videos)).toHaveLength(2)
  })

  it('re-saving the same playlist updates it instead of duplicating', async () => {
    const cookie = await signUp('PlaylistUpsert')
    const first = await json<{ playlist: SavedPlaylist }>(
      await post(
        '/api/playlists',
        { playlistId: 'PLAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', title: 'Alt' },
        { cookie },
      ),
    )
    const second = await json<{ playlist: SavedPlaylist }>(
      await post(
        '/api/playlists',
        {
          playlistId: 'PLAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          title: 'Neu',
          groupId: first.playlist.groupId!,
        },
        { cookie },
      ),
    )
    expect(second.playlist.id).toBe(first.playlist.id)
    expect(second.playlist.title).toBe('Neu')
    const listed = await json<{ playlists: SavedPlaylist[] }>(await get('/api/playlists', cookie))
    expect(listed.playlists).toHaveLength(1)
  })

  it('rejects anonymous callers and bad payloads', async () => {
    expect((await get('/api/playlists')).status).toBe(401)
    const cookie = await signUp('PlaylistGuard')
    expect((await post('/api/playlists', { playlistId: 'short' }, { cookie })).status).toBe(400)
    expect(
      (
        await post(
          '/api/playlists/does-not-exist/import',
          { groupId: 'nope', videos: [{ videoId: 'dQw4w9WgXcQ', title: 'Eins' }] },
          { cookie },
        )
      ).status,
    ).toBe(404)
  })
})
