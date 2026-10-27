import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchPlaylistPage,
  fetchPlaylistVideos,
  fetchTrackCues,
  fetchTrackList,
  fetchVideoCaptions,
  parseTimedtext,
  pickGermanTrack,
  resetVisitorDataCache,
} from './youtube'

beforeEach(() => {
  resetVisitorDataCache()
})

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function playerResponse(overrides: Record<string, unknown> = {}) {
  return {
    playabilityStatus: { status: 'OK' },
    videoDetails: { title: 'Deutsch lernen' },
    captions: {
      playerCaptionsTracklistRenderer: {
        captionTracks: [
          { languageCode: 'en', kind: '', baseUrl: 'https://x/en' },
          { languageCode: 'de', kind: 'asr', baseUrl: 'https://x/de-asr' },
          { languageCode: 'de', kind: '', baseUrl: 'https://x/de' },
        ],
      },
    },
    ...overrides,
  }
}

const SRV_XML = `<?xml version="1.0" encoding="utf-8" ?><timedtext format="3">
<body>
<p t="1360" d="1680">Hallo Welt</p>
<p t="18640" d="3240">Wir sind keine Fremden, sagt er &amp; sie lacht</p>
<p t="22640" d="4320">Du kennst die Regeln <s>and</s> so tue ich</p>
</body>`

const VTT = `WEBVTT

00:00:01.360 --> 00:00:03.040
Hallo <b>Welt</b>

00:00:18.640 --> 00:00:21.880
Zweite Zeile hier`

describe('pickGermanTrack', () => {
  it('prefers manual German over ASR and other languages', () => {
    const { track, available } = pickGermanTrack([
      { lang: 'en', kind: 'manual', baseUrl: 'e' },
      { lang: 'de', kind: 'asr', baseUrl: 'a' },
      { lang: 'de', kind: 'manual', baseUrl: 'm' },
    ])
    expect(track?.baseUrl).toBe('m')
    expect(available).toContain('de')
  })

  it('reports available languages when no German track exists', () => {
    const { track, available } = pickGermanTrack([{ lang: 'en', kind: 'manual', baseUrl: 'e' }])
    expect(track).toBeNull()
    expect(available).toEqual(['en'])
  })
})

describe('parseTimedtext', () => {
  it('parses srv XML with entities and nested tags stripped', () => {
    expect(parseTimedtext(SRV_XML)).toEqual([
      { start: 1.36, end: 3.04, text: 'Hallo Welt' },
      { start: 18.64, end: 21.88, text: 'Wir sind keine Fremden, sagt er & sie lacht' },
      { start: 22.64, end: 26.96, text: 'Du kennst die Regeln and so tue ich' },
    ])
  })

  it('parses WebVTT with tag stripping', () => {
    expect(parseTimedtext(VTT)).toEqual([
      { start: 1.36, end: 3.04, text: 'Hallo Welt' },
      { start: 18.64, end: 21.88, text: 'Zweite Zeile hier' },
    ])
  })

  it('returns nothing for blank or unknown bodies', () => {
    expect(parseTimedtext('')).toEqual([])
    expect(parseTimedtext('   ')).toEqual([])
    expect(parseTimedtext('{}')).toEqual([])
  })
})

describe('fetchTrackList', () => {
  it('reads tracks from the player response', async () => {
    let seenUrl = ''
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      seenUrl = String(url)
      return jsonResponse(playerResponse())
    })
    const { title, tracks } = await fetchTrackList(
      'dQw4w9WgXcQ',
      fetchImpl as unknown as typeof fetch,
    )
    expect(title).toBe('Deutsch lernen')
    expect(tracks).toHaveLength(3)
    expect(seenUrl).toContain('/youtubei/v1/player')
  })

  it('tells private videos apart from the bot wall', async () => {
    const privateFetch = vi.fn(async (url: string | URL | Request) =>
      String(url).includes('oembed')
        ? new Response('{}', { status: 404 })
        : jsonResponse(
            playerResponse({ playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in' } }),
          ),
    )
    await expect(
      fetchTrackList('aaaaaaaaaaa', privateFetch as unknown as typeof fetch),
    ).rejects.toThrow('private')

    const walledFetch = vi.fn(async (url: string | URL | Request) =>
      String(url).includes('oembed')
        ? jsonResponse({ title: 'Public' })
        : jsonResponse(
            playerResponse({ playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in' } }),
          ),
    )
    await expect(
      fetchTrackList('bbbbbbbbbbb', walledFetch as unknown as typeof fetch),
    ).rejects.toThrow('bot-check')
  })

  it('retries a walled video once with the refusal token', async () => {
    const bodies: unknown[] = []
    const walled = {
      playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in' },
      responseContext: { visitorData: 'TOKEN-ABC' },
    }
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).includes('oembed')) return jsonResponse({ title: 'Public' })
      bodies.push(JSON.parse(String((init?.body as string) ?? '{}')))
      return jsonResponse(bodies.length === 1 ? walled : playerResponse())
    })
    const { tracks } = await fetchTrackList('ccccccccccc', fetchImpl as unknown as typeof fetch)
    expect(tracks).toHaveLength(3)
    expect(bodies).toHaveLength(2)
    expect(JSON.stringify(bodies[0])).not.toContain('visitorData')
    expect(JSON.stringify(bodies[1])).toContain('TOKEN-ABC')
  })

  it('falls back to the embed page token when the refusal has none', async () => {
    const fetched: string[] = []
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const href = String(url)
      fetched.push(href)
      if (href.includes('oembed')) return jsonResponse({ title: 'Public' })
      if (href.includes('/embed/')) {
        return new Response('<html>"visitorData":"TOKEN-EMBED"</html>', { status: 200 })
      }
      if (fetched.filter((u) => u.includes('/youtubei/v1/player')).length === 1) {
        return jsonResponse({ playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in' } })
      }
      return jsonResponse(playerResponse())
    })
    const { tracks } = await fetchTrackList('ddddddddddd', fetchImpl as unknown as typeof fetch)
    expect(tracks).toHaveLength(3)
    expect(fetched.some((u) => u.includes('/embed/'))).toBe(true)
  })

  it('reuses a cached token proactively for the next video', async () => {
    const bodies: unknown[] = []
    const walled = {
      playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in' },
      responseContext: { visitorData: 'TOKEN-ABC' },
    }
    let playerCalls = 0
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url)
      if (href.includes('oembed')) return jsonResponse({ title: 'Public' })
      if (href.includes('/embed/')) {
        return new Response('<html>"visitorData":"TOKEN-ABC"</html>', { status: 200 })
      }
      playerCalls += 1
      bodies.push(JSON.parse(String((init?.body as string) ?? '{}')))
      if (playerCalls === 1) return jsonResponse(walled)
      return jsonResponse(playerResponse())
    })
    await fetchTrackList('eeeeeeeeeee', fetchImpl as unknown as typeof fetch)
    await fetchTrackList('fffffffffff', fetchImpl as unknown as typeof fetch)
    // Second video's first call already carries the harvested token.
    expect(JSON.stringify(bodies[2])).toContain('TOKEN-ABC')
  })

  it('retries a stubborn wall twice before reporting bot-check', async () => {
    let playerCalls = 0
    const walled = {
      playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in' },
      responseContext: { visitorData: 'TOKEN-ABC' },
    }
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const href = String(url)
      if (href.includes('oembed')) return jsonResponse({ title: 'Public' })
      if (href.includes('/youtubei/v1/player')) {
        playerCalls += 1
        return jsonResponse(walled)
      }
      return jsonResponse({})
    })
    await expect(
      fetchTrackList('ggggggggggg', fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow('bot-check')
    expect(playerCalls).toBe(4)
  })

  it('falls back to the music frontend when the wall persists', async () => {
    const walled = {
      playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in' },
      responseContext: { visitorData: 'TOKEN-ABC' },
    }
    const hosts: string[] = []
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const href = String(url)
      if (href.includes('oembed')) return jsonResponse({ title: 'Public' })
      if (href.includes('/embed/')) {
        return new Response('<html></html>', { status: 200 })
      }
      hosts.push(new URL(href).hostname)
      if (href.startsWith('https://music.youtube.com/')) return jsonResponse(playerResponse())
      return jsonResponse(walled)
    })
    const { tracks } = await fetchTrackList('hhhhhhhhhhh', fetchImpl as unknown as typeof fetch)
    expect(tracks).toHaveLength(3)
    expect(hosts[hosts.length - 1]).toBe('music.youtube.com')
  })

  it('names age gates, embed blocks and bare failures', async () => {
    const gatedFetch = vi.fn(async () =>
      jsonResponse(playerResponse({ playabilityStatus: { status: 'AGE_GATE' } })),
    )
    await expect(
      fetchTrackList('ccccccccccc', gatedFetch as unknown as typeof fetch),
    ).rejects.toThrow('age-gate')

    const embedFetch = vi.fn(async () =>
      jsonResponse(
        playerResponse({
          playabilityStatus: {
            status: 'UNPLAYABLE',
            reason: 'Playback on other websites has been disabled',
          },
        }),
      ),
    )
    await expect(
      fetchTrackList('ddddddddddd', embedFetch as unknown as typeof fetch),
    ).rejects.toThrow('embed-disabled')

    const deadFetch = vi.fn(async () =>
      jsonResponse(playerResponse({ playabilityStatus: { status: 'ERROR' } })),
    )
    await expect(
      fetchTrackList('eeeeeeeeeee', deadFetch as unknown as typeof fetch),
    ).rejects.toThrow('unplayable')
  })
})

describe('fetchTrackCues', () => {
  it('falls back to the plain track url when vtt comes back empty', async () => {
    const calls: string[] = []
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const href = String(url)
      calls.push(href)
      if (href.endsWith('&fmt=vtt')) return new Response('', { status: 200 })
      return new Response(SRV_XML, { status: 200 })
    })
    const cues = await fetchTrackCues(
      { lang: 'de', kind: 'manual', baseUrl: 'https://x/de' },
      fetchImpl as unknown as typeof fetch,
    )
    expect(cues).toHaveLength(3)
    expect(calls).toHaveLength(2)
  })
})

describe('fetchVideoCaptions', () => {
  it('picks German and parses its cues', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
      const href = String(url)
      if (href.includes('/youtubei/v1/player')) return jsonResponse(playerResponse())
      return new Response(SRV_XML, { status: 200 })
    })
    const { title, track } = await fetchVideoCaptions(
      'dQw4w9WgXcQ',
      fetchImpl as unknown as typeof fetch,
    )
    expect(title).toBe('Deutsch lernen')
    expect(track.lang).toBe('de')
    expect(track.kind).toBe('manual')
    expect(track.cues).toHaveLength(3)
  })

  it('names the available languages when German is missing', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(
        playerResponse({
          captions: {
            playerCaptionsTracklistRenderer: {
              captionTracks: [{ languageCode: 'en', kind: '', baseUrl: 'https://x/en' }],
            },
          },
        }),
      ),
    )
    await expect(
      fetchVideoCaptions('dQw4w9WgXcQ', fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow('no-german:en')
  })
})

describe('fetchPlaylistVideos', () => {
  it('collects playlistVideoRenderer entries and dedupes them', async () => {
    const browse = {
      contents: {
        twoColumnBrowseResultsRenderer: {
          tabs: [
            {
              tabRenderer: {
                content: {
                  sectionListRenderer: {
                    contents: [
                      {
                        itemSectionRenderer: {
                          contents: [
                            {
                              playlistVideoListRenderer: {
                                contents: [
                                  {
                                    playlistVideoRenderer: {
                                      videoId: 'dQw4w9WgXcQ',
                                      title: { runs: [{ text: 'Eins' }] },
                                    },
                                  },
                                  {
                                    playlistVideoRenderer: {
                                      videoId: 'dQw4w9WgXcQ',
                                      title: { runs: [{ text: 'Eins doppelt' }] },
                                    },
                                  },
                                  {
                                    playlistVideoRenderer: {
                                      videoId: 'aaaaaaaaaaa',
                                      title: { runs: [{ text: 'Zwei' }] },
                                    },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              },
            },
          ],
        },
      },
    }
    const fetchImpl = vi.fn(async () => jsonResponse(browse))
    const videos = await fetchPlaylistVideos(
      'PL12345678901234567890123456789012',
      fetchImpl as unknown as typeof fetch,
    )
    expect(videos).toEqual([
      {
        videoId: 'dQw4w9WgXcQ',
        title: 'Eins',
        thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        channelId: null,
        channelTitle: '',
        durationText: null,
      },
      {
        videoId: 'aaaaaaaaaaa',
        title: 'Zwei',
        thumbnailUrl: 'https://i.ytimg.com/vi/aaaaaaaaaaa/hqdefault.jpg',
        channelId: null,
        channelTitle: '',
        durationText: null,
      },
    ])
  })
})

describe('fetchPlaylistPage', () => {
  it('returns videos with the continuation token and the playlist title', async () => {
    const browse = {
      metadata: { playlistMetadataRenderer: { title: 'Deutschkurs' } },
      contents: {
        twoColumnBrowseResultsRenderer: {
          tabs: [
            {
              tabRenderer: {
                content: {
                  sectionListRenderer: {
                    contents: [
                      {
                        itemSectionRenderer: {
                          contents: [
                            {
                              playlistVideoListRenderer: {
                                contents: [
                                  {
                                    playlistVideoRenderer: {
                                      videoId: 'dQw4w9WgXcQ',
                                      title: { runs: [{ text: 'Eins' }] },
                                    },
                                  },
                                ],
                                continuations: [
                                  { nextContinuationData: { continuation: 'TOKEN-1' } },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              },
            },
          ],
        },
      },
    }
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String((init?.body as string) ?? '{}'))
      if (body.continuation === 'TOKEN-1') {
        return jsonResponse({
          continuationContents: {
            playlistVideoListContinuation: {
              contents: [
                {
                  playlistVideoRenderer: {
                    videoId: 'aaaaaaaaaaa',
                    title: { runs: [{ text: 'Zwei' }] },
                  },
                },
              ],
            },
          },
        })
      }
      return jsonResponse(browse)
    })
    const first = await fetchPlaylistPage(
      'PL12345678901234567890123456789012',
      null,
      fetchImpl as unknown as typeof fetch,
    )
    expect(first.videos).toEqual([
      {
        videoId: 'dQw4w9WgXcQ',
        title: 'Eins',
        thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        channelId: null,
        channelTitle: '',
        durationText: null,
      },
    ])
    expect(first.nextCursor).toBe('TOKEN-1')
    expect(first.title).toBe('Deutschkurs')

    const bodies = fetchImpl.mock.calls.map((call) =>
      JSON.parse(String((call[1] as RequestInit)?.body ?? '{}')),
    )
    expect(bodies[0]).toMatchObject({ browseId: 'VLPL12345678901234567890123456789012' })

    const second = await fetchPlaylistPage(
      'PL12345678901234567890123456789012',
      first.nextCursor,
      fetchImpl as unknown as typeof fetch,
    )
    expect(second.videos).toEqual([
      {
        videoId: 'aaaaaaaaaaa',
        title: 'Zwei',
        thumbnailUrl: 'https://i.ytimg.com/vi/aaaaaaaaaaa/hqdefault.jpg',
        channelId: null,
        channelTitle: '',
        durationText: null,
      },
    ])
    expect(second.nextCursor).toBeNull()
    const secondBodies = fetchImpl.mock.calls.map((call) =>
      JSON.parse(String((call[1] as RequestInit)?.body ?? '{}')),
    )
    expect(secondBodies[1]).toMatchObject({ continuation: 'TOKEN-1' })
  })
})
