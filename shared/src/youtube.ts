/**
 * Anonymous YouTube browsing transport types. These describe the shapes the
 * worker returns from its WEB-Innertube parsers and the metadata the browser
 * persists (follows, watch history, saved video rows). No Google account is
 * involved anywhere — everything here works with public YouTube pages.
 */
import { z } from 'zod'

/** The curated shelves in Discover. */
export const YOUTUBE_CATEGORIES = [
  {
    id: 'news',
    label: 'News',
    description: 'Tagesschau, ZDFheute and the German newsroom voices worth following.',
  },
  {
    id: 'science',
    label: 'Science',
    description: 'Kurzgesagt, Quarks and physicists who make the universe legible.',
  },
  {
    id: 'history',
    label: 'History',
    description: 'Documentaries and deep dives into how we got here.',
  },
  {
    id: 'knowledge',
    label: 'Knowledge',
    description: 'Politics, society and everyday questions, explained in clear German.',
  },
  {
    id: 'learning',
    label: 'Learning German',
    description: 'Real-life German and structured lessons for every level.',
  },
] as const

export type YoutubeCategoryId = (typeof YOUTUBE_CATEGORIES)[number]['id']
export type YoutubeCategory = (typeof YOUTUBE_CATEGORIES)[number]

/** Channels outside the starter pack still get a neutral shelf. */
export type YoutubeChannelCategory = YoutubeCategoryId | 'other'

/** One curated channel as shipped with the app. */
export interface StarterChannel {
  channelId: string
  title: string
  handle: string
  avatarUrl: string
  bannerUrl: string
  description: string
  subscriberText: string
  category: YoutubeCategoryId
}

/** A compact video card: search results, channel pages, feeds and related. */
export interface YoutubeVideoSummary {
  videoId: string
  title: string
  channelId: string | null
  channelTitle: string
  channelAvatarUrl: string | null
  thumbnailUrl: string
  durationText: string | null
  durationSeconds: number | null
  viewCountText: string | null
  publishedText: string | null
  /** ISO timestamp when the upstream parser knows one (RSS, player meta). */
  publishedAt: string | null
}

/** Header metadata shared by search, channel pages and followed rows. */
export interface YoutubeChannelSummary {
  channelId: string
  title: string
  handle: string
  avatarUrl: string
  bannerUrl: string
  description: string
  subscriberText: string
  category: YoutubeChannelCategory
}

export interface FollowedChannel extends YoutubeChannelSummary {
  id: string
  createdAt: string
}

export interface YoutubePlaylistSummary {
  playlistId: string
  title: string
  thumbnailUrl: string | null
  channelId: string | null
  channelTitle: string
  channelAvatarUrl: string | null
  videoCountText: string | null
}

export type YoutubeSearchType = 'all' | 'video' | 'channel' | 'playlist' | 'live'

export const youtubeSearchTypeSchema = z.enum(['all', 'video', 'channel', 'playlist', 'live'])

/** YouTube's public search ordering filters. */
export type YoutubeSearchSort = 'relevance' | 'date' | 'views' | 'rating'
export type YoutubeSearchUpload = 'any' | 'hour' | 'today' | 'week' | 'month' | 'year'
export type YoutubeSearchDuration = 'any' | 'short' | 'medium' | 'long'

export interface YoutubeSearchFilters {
  sort?: YoutubeSearchSort
  uploaded?: YoutubeSearchUpload
  duration?: YoutubeSearchDuration
}

export const youtubeSearchFiltersSchema = z.object({
  sort: z.enum(['relevance', 'date', 'views', 'rating']).optional(),
  uploaded: z.enum(['any', 'hour', 'today', 'week', 'month', 'year']).optional(),
  duration: z.enum(['any', 'short', 'medium', 'long']).optional(),
})

export const DEFAULT_YOUTUBE_SEARCH_FILTERS = {
  sort: 'relevance',
  uploaded: 'any',
  duration: 'any',
} as const satisfies Required<YoutubeSearchFilters>

export interface YoutubeSuggestions {
  suggestions: string[]
}

export type YoutubeSearchResult =
  | ({ kind: 'video' } & YoutubeVideoSummary)
  | ({ kind: 'channel' } & YoutubeChannelSummary)
  | ({ kind: 'playlist' } & YoutubePlaylistSummary)

export interface YoutubeSearchPage {
  results: YoutubeSearchResult[]
  nextCursor: string | null
}

export interface YoutubeChannelPage {
  /** Null on continuation pages — the client keeps the header it already has. */
  channel: YoutubeChannelSummary | null
  followed: boolean
  tab: 'videos' | 'playlists'
  videos: YoutubeVideoSummary[]
  playlists: YoutubePlaylistSummary[]
  nextCursor: string | null
}

export interface YoutubeRelatedPage {
  videos: YoutubeVideoSummary[]
}

export interface WatchHistoryItem {
  id: string
  videoId: string
  title: string
  channelId: string | null
  channelTitle: string
  thumbnailUrl: string
  durationText: string | null
  positionSeconds: number
  durationSeconds: number | null
  watchedAt: string
}

/** One shelf in Discover, already grouped by the shared category order. */
export interface YoutubeDiscoverShelf {
  category: YoutubeCategory
  channels: StarterChannel[]
}

export interface YoutubeHome {
  history: WatchHistoryItem[]
  followed: FollowedChannel[]
  feed: YoutubeVideoSummary[]
  discover: YoutubeDiscoverShelf[]
  starterTotal: number
  followingCount: number
}

/**
 * Query for the home feed. With `latestPerChannel`, the worker returns only
 * the newest upload from each followed channel — or from `channelIds` when
 * the reader has picked a subset. An empty `channelIds` means every channel.
 */
export interface YoutubeHomeQuery {
  latestPerChannel?: boolean
  channelIds?: string[]
}

/**
 * Player metadata. `durationSeconds` is raw seconds (history/resume need it);
 * the cards use the formatted `durationText` on summaries instead.
 */
export interface VideoMetadata {
  videoId: string
  title: string
  channelId: string | null
  channelTitle: string
  thumbnailUrl: string
  durationSeconds: number | null
  viewCount: number | null
  description: string
  publishedAt: string | null
}

export interface FollowChannelInput {
  channelId: string
  title?: string
  handle?: string
  avatarUrl?: string
  bannerUrl?: string
  description?: string
  subscriberText?: string
  category?: YoutubeChannelCategory
}

export const followChannelSchema = z.object({
  channelId: z.string().regex(/^UC[A-Za-z0-9_-]{20,30}$/, 'Not a YouTube channel id.'),
  title: z.string().trim().min(1).max(300).optional(),
  handle: z.string().trim().max(300).optional(),
  avatarUrl: z.string().max(2000).optional(),
  bannerUrl: z.string().max(2000).optional(),
  description: z.string().trim().max(2000).optional(),
  subscriberText: z.string().trim().max(80).optional(),
  category: z.enum(['news', 'science', 'history', 'knowledge', 'learning', 'other']).optional(),
})
export type FollowChannelRequest = z.infer<typeof followChannelSchema>

export interface WatchHistoryInput {
  videoId: string
  title?: string
  channelId?: string | null
  channelTitle?: string
  thumbnailUrl?: string
  durationText?: string | null
  positionSeconds?: number
  durationSeconds?: number | null
}

export const watchHistorySchema = z.object({
  videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/, 'Not a YouTube video id.'),
  title: z.string().trim().min(1).max(300).optional(),
  channelId: z.string().max(64).nullable().optional(),
  channelTitle: z.string().trim().max(300).optional(),
  thumbnailUrl: z.string().max(2000).optional(),
  durationText: z.string().trim().max(40).nullable().optional(),
  positionSeconds: z.number().min(0).max(86_400).optional(),
  durationSeconds: z.number().min(0).max(86_400).nullable().optional(),
})
export type WatchHistoryRequest = z.infer<typeof watchHistorySchema>

/** Legacy playlist rows gain optional thumbnails and durations in the hub. */
export interface PlaylistVideoMeta {
  thumbnailUrl?: string
  channelId?: string | null
  channelTitle?: string
  durationText?: string | null
}

export interface PlaylistPageMeta {
  playlistId: string
  title: string | null
  videos: import('./video').PlaylistVideo[]
  nextCursor: string | null
  thumbnailUrl?: string | null
  channelId?: string | null
  channelTitle?: string | null
  videoCountText?: string | null
}
