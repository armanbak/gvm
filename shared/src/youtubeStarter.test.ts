import { describe, expect, it } from 'vitest'
import { STARTER_CHANNELS } from './youtubeStarter'

describe('starter channels', () => {
  it('has unique channel ids and complete public photos', () => {
    const ids = new Set(STARTER_CHANNELS.map((channel) => channel.channelId))
    expect(ids.size).toBe(STARTER_CHANNELS.length)
    for (const channel of STARTER_CHANNELS) {
      expect(channel.channelId).toMatch(/^UC[A-Za-z0-9_-]{20,30}$/)
      expect(channel.avatarUrl).toMatch(/^https:\/\/yt3\.googleusercontent\.com\//)
      expect(channel.bannerUrl).toMatch(/^https:\/\/yt3\.googleusercontent\.com\//)
      expect(channel.title.length).toBeGreaterThan(1)
    }
  })

  it('covers the requested German news, science, knowledge and history picks', () => {
    const titles = new Set(STARTER_CHANNELS.map((channel) => channel.title))
    expect(titles.has('Dinge Erklärt – Kurzgesagt')).toBe(true)
    expect(titles.has('Kurzgesagt – In a Nutshell')).toBe(true)
    expect(titles.has('ZDF heute-show')).toBe(true)
    expect(titles.has('Terra Xplore')).toBe(true)
    expect(titles.has('Quarks Dimension Ralph')).toBe(true)
    expect(titles.has('SandRhoman Geschichte')).toBe(true)
    expect(titles.has('Learn German with Anja')).toBe(true)
    expect(titles.has('Deutsch für Euch')).toBe(true)
  })

  it('keeps every shelf populated', () => {
    for (const category of ['news', 'science', 'history', 'knowledge', 'learning'] as const) {
      expect(STARTER_CHANNELS.some((channel) => channel.category === category)).toBe(true)
    }
  })
})
