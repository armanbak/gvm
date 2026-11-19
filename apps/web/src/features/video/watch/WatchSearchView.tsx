import { useEffect, useMemo, useState } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import {
  ArrowUpRight,
  CaretDown,
  Check,
  MagnifyingGlass,
  SlidersHorizontal,
  Sparkle,
  Trash,
  Users,
} from '@phosphor-icons/react'
import {
  STARTER_CHANNELS,
  YOUTUBE_CATEGORIES,
  type YoutubeCategoryId,
  type YoutubePlaylistSummary,
  type YoutubeSearchDuration,
  type YoutubeSearchResult,
  type YoutubeSearchSort,
  type YoutubeSearchType,
  type YoutubeSearchUpload,
  type YoutubeVideoSummary,
} from '@wortschatz/shared'
import { useLazySearchYoutubeQuery, useSearchYoutubeQuery } from '../../api/apiSlice'
import { ChannelCard, PlaylistCard, SectionHeader, VideoRow, WatchEmpty } from './cards'

interface WatchSearchViewProps {
  query: string
  followedIds: Set<string>
  savedPlaylistIds: Set<string>
  onSearch: (query: string) => void
  onPlay: (video: YoutubeVideoSummary) => void
  onOpenChannel: (channelId: string) => void
  onOpenPlaylist: (playlistId: string) => void
  onOpenChannels: () => void
  onSavePlaylist: (playlist: YoutubePlaylistSummary) => void
}

const TYPES: { value: YoutubeSearchType; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'video', label: 'Videos' },
  { value: 'channel', label: 'Channels' },
  { value: 'playlist', label: 'Playlists' },
  { value: 'live', label: 'Live' },
]

const SORT_OPTIONS: { value: YoutubeSearchSort; label: string }[] = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'date', label: 'Newest' },
  { value: 'views', label: 'View count' },
  { value: 'rating', label: 'Rating' },
]

const UPLOAD_OPTIONS: { value: YoutubeSearchUpload; label: string }[] = [
  { value: 'any', label: 'Any time' },
  { value: 'hour', label: 'Last hour' },
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'year', label: 'This year' },
]

const DURATION_OPTIONS: { value: YoutubeSearchDuration; label: string }[] = [
  { value: 'any', label: 'Any length' },
  { value: 'short', label: 'Under 4 minutes' },
  { value: 'medium', label: '4–20 minutes' },
  { value: 'long', label: 'Over 20 minutes' },
]

const SUGGESTIONS = ['tagesschau', 'Kurzgesagt', 'MrWissen2go', 'Easy German']
const RECENT_KEY = 'wortschatz.watch.searches.v1'

const CATEGORY_SEARCH: Record<YoutubeCategoryId, string> = {
  news: 'tagesschau',
  science: 'Kurzgesagt',
  history: 'Terra X History',
  knowledge: 'MrWissen2go',
  learning: 'Easy German',
}

function loadRecent(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as unknown
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string').slice(0, 6)
      : []
  } catch {
    return []
  }
}

function resultKey(result: YoutubeSearchResult): string {
  if (result.kind === 'video') return `video:${result.videoId}`
  if (result.kind === 'channel') return `channel:${result.channelId}`
  return `playlist:${result.playlistId}`
}

/** A compact dropdown filter, matching YouTube's search refinement menus. */
function FilterMenu<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  const current = options.find((option) => option.value === value)?.label ?? value
  return (
    // Non-modal: filtering must not lock the page scroll.
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        <button
          type="button"
          aria-label={`${label}: ${current}`}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-muted transition hover:border-accent hover:text-text data-[state=open]:border-accent data-[state=open]:text-text"
        >
          <span>{label}</span>
          <span className="text-text">{current}</span>
          <CaretDown size={11} weight="bold" />
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="start"
          sideOffset={6}
          className="z-50 min-w-[210px] rounded-2xl border border-border bg-surface p-1.5 shadow-2xl shadow-black/15"
        >
          <Menu.RadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
            {options.map((option) => (
              <Menu.RadioItem
                key={option.value}
                value={option.value}
                className="flex cursor-pointer select-none items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface-2"
              >
                {option.label}
                <Menu.ItemIndicator>
                  <Check size={14} weight="bold" className="text-accent" />
                </Menu.ItemIndicator>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** Search all of public YouTube, with the filters the YouTube site offers. */
export function WatchSearchView({
  query,
  followedIds,
  savedPlaylistIds,
  onSearch,
  onPlay,
  onOpenChannel,
  onOpenPlaylist,
  onOpenChannels,
  onSavePlaylist,
}: WatchSearchViewProps) {
  const [type, setType] = useState<YoutubeSearchType>('all')
  const [sort, setSort] = useState<YoutubeSearchSort>('relevance')
  const [uploaded, setUploaded] = useState<YoutubeSearchUpload>('any')
  const [duration, setDuration] = useState<YoutubeSearchDuration>('any')
  const [extra, setExtra] = useState<YoutubeSearchResult[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [recent, setRecent] = useState<string[]>(loadRecent)
  const { data, isFetching, error } = useSearchYoutubeQuery(
    { q: query, type, sort, uploaded, duration },
    { skip: !query },
  )
  const [loadMore, loadState] = useLazySearchYoutubeQuery()

  useEffect(() => {
    setExtra([])
    setNextCursor(null)
  }, [query, type, sort, uploaded, duration])

  useEffect(() => {
    setNextCursor(data?.nextCursor ?? null)
  }, [data])

  // Keep a short, private search history on this device only.
  useEffect(() => {
    const term = query.trim()
    if (!term) return
    setRecent((previous) => {
      const next = [
        term,
        ...previous.filter((item) => item.toLowerCase() !== term.toLowerCase()),
      ].slice(0, 6)
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next))
      } catch {
        /* private mode: history simply does not survive a reload */
      }
      return next
    })
  }, [query])

  const results = [...(data?.results ?? []), ...extra]
  const seen = new Set<string>()
  const unique = results.filter((result) => {
    const key = resultKey(result)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const videos = unique.filter(
    (result): result is YoutubeSearchResult & { kind: 'video' } => result.kind === 'video',
  )
  const channels = unique.filter(
    (result): result is YoutubeSearchResult & { kind: 'channel' } => result.kind === 'channel',
  )
  const playlists = unique.filter(
    (result): result is YoutubeSearchResult & { kind: 'playlist' } => result.kind === 'playlist',
  )

  const activeFilters = sort !== 'relevance' || uploaded !== 'any' || duration !== 'any'
  const resultSummary = [
    TYPES.find((item) => item.value === type)?.label,
    sort !== 'relevance' ? SORT_OPTIONS.find((item) => item.value === sort)?.label : null,
    uploaded !== 'any' ? UPLOAD_OPTIONS.find((item) => item.value === uploaded)?.label : null,
    duration !== 'any' ? DURATION_OPTIONS.find((item) => item.value === duration)?.label : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const explore = useMemo(
    () =>
      YOUTUBE_CATEGORIES.map((category) => ({
        category,
        query: CATEGORY_SEARCH[category.id],
        channel:
          STARTER_CHANNELS.find(
            (channel) => channel.category === category.id && channel.bannerUrl,
          ) ?? STARTER_CHANNELS.find((channel) => channel.category === category.id),
      })),
    [],
  )

  function resetFilters(): void {
    setSort('relevance')
    setUploaded('any')
    setDuration('any')
  }

  function clearRecent(): void {
    setRecent([])
    try {
      localStorage.removeItem(RECENT_KEY)
    } catch {
      /* private mode */
    }
  }

  async function handleLoadMore(): Promise<void> {
    if (!nextCursor || !query) return
    try {
      const page = await loadMore({
        q: query,
        type,
        cursor: nextCursor,
        sort,
        uploaded,
        duration,
      }).unwrap()
      setExtra((previous) => [...previous, ...page.results])
      setNextCursor(page.nextCursor)
    } catch {
      /* the inline error from the first page already explains upstream failures */
    }
  }

  if (!query) {
    return (
      <div className="mt-4 space-y-8">
        <section className="relative overflow-hidden rounded-[28px] border border-border bg-surface px-5 py-10 text-center shadow-sm sm:px-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-16 -top-20 h-64 w-64 rounded-full bg-accent/15 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -right-10 h-64 w-64 rounded-full bg-teal/15 blur-3xl"
          />
          <div className="relative">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-2 text-accent-strong shadow-sm">
              <MagnifyingGlass size={26} weight="duotone" />
            </span>
            <h2 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
              Search all of YouTube
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-muted">
              German news, science, history and language learning — with captions, transcripts and
              your saved words in one place. Start with a topic or a channel.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="rounded-full border border-border bg-surface px-3.5 py-1.5 text-sm font-semibold transition hover:border-accent hover:text-accent-strong"
                  onClick={() => onSearch(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
            {recent.length > 0 && (
              <div className="mx-auto mt-7 max-w-2xl border-t border-border pt-5">
                <div className="flex items-center justify-center gap-3">
                  <p className="muted-label">Recent searches</p>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-danger"
                    onClick={clearRecent}
                  >
                    <Trash size={12} weight="bold" />
                    Clear
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap justify-center gap-2">
                  {recent.map((term) => (
                    <button
                      key={term}
                      type="button"
                      className="rounded-full bg-surface-2 px-3 py-1.5 text-sm text-muted transition hover:text-text"
                      onClick={() => onSearch(term)}
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        <section aria-label="Explore German YouTube">
          <SectionHeader
            title="Explore German YouTube"
            description="Curated doorways into the channels people actually learn from."
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {explore.map(({ category, query: term, channel }) => (
              <button
                key={category.id}
                type="button"
                onClick={() => onSearch(term)}
                className="group relative aspect-[16/10] overflow-hidden rounded-3xl border border-border bg-surface text-left shadow-sm transition duration-300 hover:-translate-y-0.5 hover:shadow-xl"
              >
                {channel && (
                  <img
                    src={channel.bannerUrl || channel.avatarUrl}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover opacity-75 blur-[2px] transition duration-500 group-hover:scale-105"
                  />
                )}
                <span className="absolute inset-0 bg-black/40" />
                <span className="absolute inset-0 bg-gradient-to-t from-black via-black/80 to-black/30" />
                <span className="absolute inset-x-0 bottom-0 p-4 text-white drop-shadow-sm">
                  <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/60">
                    Explore
                  </span>
                  <span className="mt-1 block text-xl font-bold tracking-tight">
                    {category.label}
                  </span>
                  <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-white/80">
                    {category.description}
                  </span>
                </span>
                <span className="absolute right-3 top-3 rounded-full bg-white/15 p-2 text-white backdrop-blur-sm transition group-hover:bg-white/25">
                  <ArrowUpRight size={15} weight="bold" />
                </span>
              </button>
            ))}
            <button
              type="button"
              onClick={onOpenChannels}
              className="group relative flex aspect-[16/10] flex-col justify-end overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-accent-soft via-surface-2 to-die-soft p-4 text-left shadow-sm transition duration-300 hover:-translate-y-0.5 hover:shadow-xl"
            >
              <Users
                size={132}
                weight="duotone"
                className="absolute -right-4 -top-4 text-accent/20 transition duration-500 group-hover:scale-110"
              />
              <span className="relative text-[10px] font-bold uppercase tracking-[0.18em] text-accent-strong">
                Directory
              </span>
              <span className="relative mt-1 block text-xl font-bold tracking-tight">
                All channels
              </span>
              <span className="relative mt-1 block text-xs leading-relaxed text-muted">
                {STARTER_CHANNELS.length} curated starting points, plus any channel you add.
              </span>
              <span className="absolute right-3 top-3 rounded-full bg-surface/70 p-2 text-accent-strong backdrop-blur-sm transition group-hover:bg-surface">
                <ArrowUpRight size={15} weight="bold" />
              </span>
            </button>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="mt-4 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="muted-label">Search results</p>
          <h2 className="text-xl font-bold tracking-tight">{query}</h2>
          <p className="mt-0.5 text-xs text-muted">{resultSummary}</p>
        </div>
        <div className="no-scrollbar flex gap-1 overflow-x-auto rounded-full border border-border bg-surface-2 p-1">
          {TYPES.map((item) => (
            <button
              key={item.value}
              type="button"
              className={[
                'rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors',
                type === item.value
                  ? 'bg-surface text-text shadow-sm'
                  : 'text-muted hover:text-text',
              ].join(' ')}
              aria-pressed={type === item.value}
              onClick={() => setType(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-2 shadow-sm">
        <span className="inline-flex items-center gap-1.5 px-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
          <SlidersHorizontal size={14} weight="bold" />
          Filters
        </span>
        <FilterMenu label="Sort" value={sort} options={SORT_OPTIONS} onChange={setSort} />
        <FilterMenu
          label="Uploaded"
          value={uploaded}
          options={UPLOAD_OPTIONS}
          onChange={setUploaded}
        />
        <FilterMenu
          label="Duration"
          value={duration}
          options={DURATION_OPTIONS}
          onChange={setDuration}
        />
        {activeFilters && (
          <button
            type="button"
            className="rounded-full px-2.5 py-1.5 text-xs font-semibold text-muted hover:text-danger"
            onClick={resetFilters}
          >
            Reset
          </button>
        )}
        <span className="ml-auto hidden px-2 text-xs text-muted sm:block">
          {unique.length > 0 ? `${unique.length} results` : 'Searching public YouTube'}
        </span>
      </div>

      {error && (
        <div className="rounded-2xl border border-danger/30 bg-danger-soft/50 p-4 text-sm">
          <p className="font-semibold">YouTube did not answer.</p>
          <p className="mt-0.5 text-muted">Wait a moment, then try the search again.</p>
        </div>
      )}

      {isFetching && unique.length === 0 && (
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-surface p-4 text-sm text-muted">
          <Sparkle size={18} weight="duotone" className="animate-pulse" />
          Searching YouTube…
        </div>
      )}

      {!isFetching && !error && unique.length === 0 && (
        <WatchEmpty title="No results">
          Try a shorter search, a channel handle, or switch the filter.
        </WatchEmpty>
      )}

      {videos.length > 0 && (
        <section aria-label="Videos">
          <SectionHeader
            title="Videos"
            description="Tap a result to open the player with German subtitles."
          />
          <div className="space-y-5">
            {videos.map((video) => (
              <VideoRow
                key={video.videoId}
                video={video}
                onPlay={onPlay}
                onOpenChannel={onOpenChannel}
              />
            ))}
          </div>
        </section>
      )}

      {channels.length > 0 && (
        <section aria-label="Channels">
          <SectionHeader
            title="Channels"
            description="Follow a channel to put its latest uploads into your home feed."
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {channels.map((channel) => (
              <ChannelCard
                key={channel.channelId}
                channel={channel}
                following={followedIds.has(channel.channelId)}
                onOpen={onOpenChannel}
                compact
              />
            ))}
          </div>
        </section>
      )}

      {playlists.length > 0 && (
        <section aria-label="Playlists">
          <SectionHeader
            title="Playlists"
            description="Open a public playlist and study its videos with subtitles."
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {playlists.map((playlist) => (
              <PlaylistCard
                key={playlist.playlistId}
                playlist={playlist}
                onOpen={onOpenPlaylist}
                saved={savedPlaylistIds.has(playlist.playlistId)}
                onSave={() => onSavePlaylist(playlist)}
              />
            ))}
          </div>
        </section>
      )}

      {nextCursor && (
        <div className="flex justify-center">
          <button
            type="button"
            className="btn btn-outline min-w-[200px]"
            disabled={loadState.isFetching}
            onClick={() => void handleLoadMore()}
          >
            {loadState.isFetching ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}
    </div>
  )
}
