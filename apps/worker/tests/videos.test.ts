import { describe, expect, it } from 'vitest'
import { del, get, json, post, put, signUp } from './helpers'

interface Group {
  id: string
  name: string
  categoryId: string
}

interface Video {
  id: string
  groupId: string
  videoId: string
  title: string
}

interface Library {
  groups: (Group & { videos: Video[] })[]
}

describe('video library', () => {
  it('creates a group with a backing category and lists it', async () => {
    const cookie = await signUp('VideoLib')
    const created = await json<{ group: Group }>(
      await post('/api/videos/groups', { name: 'Deutsch' }, { cookie }),
    )
    expect(created.group.name).toBe('Deutsch')
    expect(created.group.categoryId).toBeTruthy()

    const categories = await json<{ categories: { id: string; name: string }[] }>(
      await get('/api/categories', cookie),
    )
    expect(categories.categories.map((c) => c.name)).toContain('Deutsch')

    const library = await json<Library>(await get('/api/videos/library', cookie))
    expect(library.groups).toHaveLength(1)
    expect(library.groups[0]?.videos).toEqual([])
  })

  it('saves, renames and moves videos, rejecting duplicates', async () => {
    const cookie = await signUp('VideoCrud')
    const first = await json<{ group: Group }>(
      await post('/api/videos/groups', { name: 'A' }, { cookie }),
    )
    const second = await json<{ group: Group }>(
      await post('/api/videos/groups', { name: 'B' }, { cookie }),
    )
    const saved = await json<{ video: Video }>(
      await post(
        '/api/videos/videos',
        { groupId: first.group.id, videoId: 'dQw4w9WgXcQ', title: 'Mein Video' },
        { cookie },
      ),
    )
    expect(saved.video.title).toBe('Mein Video')

    const dupe = await post(
      '/api/videos/videos',
      { groupId: first.group.id, videoId: 'dQw4w9WgXcQ', title: 'Nochmal' },
      { cookie },
    )
    expect(dupe.status).toBe(400)

    const renamed = await json<{ video: Video }>(
      await put(`/api/videos/videos/${saved.video.id}`, { title: 'Neuer Name' }, { cookie }),
    )
    expect(renamed.video.title).toBe('Neuer Name')

    const moved = await json<{ video: Video }>(
      await put(`/api/videos/videos/${saved.video.id}`, { groupId: second.group.id }, { cookie }),
    )
    expect(moved.video.groupId).toBe(second.group.id)

    expect((await del(`/api/videos/videos/${saved.video.id}`, undefined, { cookie })).status).toBe(200)
    const library = await json<Library>(await get('/api/videos/library', cookie))
    expect(library.groups.flatMap((g) => g.videos)).toEqual([])
  })

  it('renames the backing category with the group and deletes both', async () => {
    const cookie = await signUp('VideoGroupSync')
    const created = await json<{ group: Group }>(
      await post('/api/videos/groups', { name: 'Alt' }, { cookie }),
    )
    const renamed = await json<{ group: Group }>(
      await put(`/api/videos/groups/${created.group.id}`, { name: 'Neu' }, { cookie }),
    )
    expect(renamed.group.name).toBe('Neu')

    const categories = await json<{ categories: { id: string; name: string }[] }>(
      await get('/api/categories', cookie),
    )
    expect(
      categories.categories.find((c) => c.id === created.group.categoryId)?.name,
    ).toBe('Neu')

    expect((await del(`/api/videos/groups/${created.group.id}`, undefined, { cookie })).status).toBe(
      200,
    )
    const after = await json<Library>(await get('/api/videos/library', cookie))
    expect(after.groups).toEqual([])
    const cats = await json<{ categories: { id: string }[] }>(await get('/api/categories', cookie))
    expect(cats.categories.some((c) => c.id === created.group.categoryId)).toBe(false)
  })

  it('rejects anonymous callers and bad payloads', async () => {
    expect((await get('/api/videos/library')).status).toBe(401)
    const cookie = await signUp('VideoGuard')
    expect((await post('/api/videos/groups', { name: '  ' }, { cookie })).status).toBe(400)
    expect(
      (await post('/api/videos/videos', { groupId: 'nope', videoId: 'x', title: 'T' }, { cookie }))
        .status,
    ).toBe(400)
  })

  it('renames the filed section when the video name changes', async () => {
    const cookie = await signUp('VideoSectionSync')
    const created = await json<{ group: Group }>(
      await post('/api/videos/groups', { name: 'Filme' }, { cookie }),
    )
    const saved = await json<{ video: Video }>(
      await post(
        '/api/videos/videos',
        { groupId: created.group.id, videoId: 'dQw4w9WgXcQ', title: 'Mein Video' },
        { cookie },
      ),
    )
    // Sections are filed lazily at lookup time; mimic one by creating it.
    await json(
      await post(
        '/api/sections',
        { categoryId: created.group.categoryId, name: 'Mein Video' },
        { cookie },
      ),
    )
    const renamed = await json<{ video: Video; sectionRenamed: boolean }>(
      await put(`/api/videos/videos/${saved.video.id}`, { title: 'Neuer Name' }, { cookie }),
    )
    expect(renamed.video.title).toBe('Neuer Name')
    expect(renamed.sectionRenamed).toBe(true)
    const sections = await json<{ sections: { name: string; categoryId: string }[] }>(
      await get('/api/sections', cookie),
    )
    const names = sections.sections
      .filter((s) => s.categoryId === created.group.categoryId)
      .map((s) => s.name)
    expect(names).toContain('Neuer Name')
    expect(names).not.toContain('Mein Video')
  })

  it('leaves sections alone when the target name is taken', async () => {
    const cookie = await signUp('VideoSectionClash')
    const created = await json<{ group: Group }>(
      await post('/api/videos/groups', { name: 'Serien' }, { cookie }),
    )
    const saved = await json<{ video: Video }>(
      await post(
        '/api/videos/videos',
        { groupId: created.group.id, videoId: 'dQw4w9WgXcQ', title: 'Erstes Video' },
        { cookie },
      ),
    )
    await json(
      await post(
        '/api/sections',
        { categoryId: created.group.categoryId, name: 'Erstes Video' },
        { cookie },
      ),
    )
    await json(
      await post(
        '/api/sections',
        { categoryId: created.group.categoryId, name: 'Zweites Video' },
        { cookie },
      ),
    )
    const renamed = await json<{ video: Video; sectionRenamed: boolean }>(
      await put(`/api/videos/videos/${saved.video.id}`, { title: 'Zweites Video' }, { cookie }),
    )
    expect(renamed.video.title).toBe('Zweites Video')
    expect(renamed.sectionRenamed).toBe(false)
    const sections = await json<{ sections: { name: string; categoryId: string }[] }>(
      await get('/api/sections', cookie),
    )
    const names = sections.sections
      .filter((s) => s.categoryId === created.group.categoryId)
      .map((s) => s.name)
    expect(names).toContain('Erstes Video')
    expect(names).toContain('Zweites Video')
  })
})
