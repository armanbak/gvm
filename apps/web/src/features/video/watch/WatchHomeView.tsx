import {
  ArrowRight,
  ArrowsClockwise,
  Compass,
  PlayCircle,
  Sparkle,
  Users,
  YoutubeLogo,
} from '@phosphor-icons/react'
import {
  STARTER_CHANNELS,
  type WatchHistoryItem,
  type YoutubeHome,
  type YoutubeVideoSummary,
} from '@wortschatz/shared'
import {
  ChannelCard,
  SectionHeader,
  VideoCard,
  VideoGrid,
  VideoSkeleton,
  WatchEmpty,
  historyToVideo,
  watchProgress,
} from './cards'

interface WatchHomeViewProps {
  home: YoutubeHome | undefined
  loading: boolean
  error: boolean
  followedIds: Set<string>
  ignoredIds: Set<string>
  followingStarter: boolean
  followingStarterBusy: boolean
  refreshing: boolean
  onPlay: (video: YoutubeVideoSummary, resumeSeconds?: number) => void
  onOpenChannel: (channelId: string) => void
  onOpenChannels: () => void
  onOpenSearch: (query?: string) => void
  onOpenHistory: () => void
  onFollowStarter: () => void
  onRefresh: () => void
  onRemoveHistory: (item: WatchHistoryItem) => void
  onIgnoreChannel: (channelId: string) => void
}

/**
 * The landing page of the hub: Continue watching, a chronological feed from
 * followed channels, and the curated Discover shelves. Fresh accounts see a
 * large starter-pack invitation instead of an empty page.
 */
export function WatchHomeView({
  home,
  loading,
  error,
  followedIds,
  ignoredIds,
  followingStarter,
  followingStarterBusy,
  refreshing,
  onPlay,
  onOpenChannel,
  onOpenChannels,
  onOpenSearch,
  onOpenHistory,
  onFollowStarter,
  onRefresh,
  onRemoveHistory,
  onIgnoreChannel,
}: WatchHomeViewProps) {
  const history = home?.history ?? []
  const feed = home?.feed ?? []
  const discover = (home?.discover ?? [])
    .map((shelf) => ({
      ...shelf,
      channels: shelf.channels.filter((channel) => !ignoredIds.has(channel.channelId)),
    }))
    .filter((shelf) => shelf.channels.length > 0)
  const followed = home?.followed ?? []
  const followingCount = home?.followingCount ?? 0
  const starterTotal = home?.starterTotal ?? STARTER_CHANNELS.length

  return (
    <div className="mt-4 space-y-6">
      <section className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-accent-strong">
              <Sparkle size={13} weight="fill" />
              Dein YouTube auf Deutsch
            </span>
            <h2 className="mt-2 max-w-2xl text-xl font-bold leading-tight tracking-tight sm:text-2xl">
              Watch, understand, and keep the words.
            </h2>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted">
              German videos with captions: tap a word to learn it, and pick up where you stopped.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={() => onOpenSearch()}>
              <Compass size={17} weight="bold" />
              Search YouTube
            </button>
            {!followingStarter && (
              <button
                type="button"
                className="btn btn-outline"
                disabled={followingStarterBusy}
                onClick={onFollowStarter}
              >
                <Sparkle size={17} weight="bold" />
                {followingStarterBusy ? 'Adding channels…' : 'Follow the starter pack'}
              </button>
            )}
          </div>
        </div>
        <p className="mt-3 text-xs font-semibold text-muted">
          {followingCount} followed · {feed.length} new uploads · {starterTotal} starting points
        </p>
      </section>

      {error && (
        <div className="rounded-2xl border border-danger/30 bg-danger-soft/50 p-4 text-sm">
          <p className="font-semibold">The home feed could not be loaded.</p>
          <p className="mt-0.5 text-muted">Search and channel browsing still work.</p>
        </div>
      )}

      {!loading && followed.length > 0 && (
        <section aria-label="Your channels">
          <SectionHeader
            title="Your channels"
            action={
              <button
                type="button"
                className="inline-flex items-center gap-1 text-sm font-semibold text-accent-strong hover:underline"
                onClick={onOpenChannels}
              >
                Manage
                <ArrowRight size={15} weight="bold" />
              </button>
            }
          />
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
            {followed.map((channel) => (
              <button
                key={channel.channelId}
                type="button"
                onClick={() => onOpenChannel(channel.channelId)}
                className="group w-[104px] shrink-0 rounded-2xl p-2 text-center transition hover:bg-surface-2"
              >
                <span className="mx-auto block h-16 w-16 overflow-hidden rounded-full border-2 border-surface bg-surface-2 shadow-sm transition group-hover:border-accent/40">
                  {channel.avatarUrl ? (
                    <img
                      src={channel.avatarUrl}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-muted">
                      <Users size={20} />
                    </span>
                  )}
                </span>
                <span className="mt-2 block truncate text-xs font-semibold">{channel.title}</span>
                <span className="block truncate text-[10px] text-muted">
                  {channel.subscriberText || 'YouTube'}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {loading && (
        <section aria-label="Loading videos">
          <SectionHeader title="Latest from your channels" />
          <VideoSkeleton count={3} />
        </section>
      )}

      {!loading && history.length > 0 && (
        <section aria-label="Continue watching">
          <SectionHeader
            title="Continue watching"
            action={
              <button
                type="button"
                className="inline-flex items-center gap-1 text-sm font-semibold text-accent-strong hover:underline"
                onClick={onOpenHistory}
              >
                <PlayCircle size={15} weight="bold" />
                View all
              </button>
            }
          />
          <div className="no-scrollbar -mx-1 flex gap-4 overflow-x-auto px-1 pb-1">
            {history.slice(0, 12).map((item) => {
              const video = historyToVideo(item)
              return (
                <VideoCard
                  key={item.videoId}
                  video={video}
                  progress={watchProgress(item)}
                  className="w-[250px] shrink-0 sm:w-[300px]"
                  onPlay={(selected) => onPlay(selected, item.positionSeconds)}
                  onRemove={() => onRemoveHistory(item)}
                />
              )
            })}
          </div>
        </section>
      )}

      {!loading && feed.length > 0 && (
        <section aria-label="Latest from your channels">
          <SectionHeader
            title="Latest from your channels"
            action={
              <div className="flex items-center gap-2">
                <span className="hidden items-center gap-1 text-xs font-semibold text-muted sm:inline-flex">
                  <YoutubeLogo size={16} weight="fill" />
                  Public YouTube feed
                </span>
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={refreshing}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold text-muted transition hover:text-text disabled:opacity-60"
                >
                  <ArrowsClockwise
                    size={13}
                    weight="bold"
                    className={refreshing ? 'animate-spin' : ''}
                  />
                  Refresh
                </button>
              </div>
            }
          />
          <VideoGrid>
            {feed.map((video) => (
              <VideoCard key={video.videoId} video={video} onPlay={onPlay} />
            ))}
          </VideoGrid>
        </section>
      )}

      {!loading && feed.length === 0 && history.length === 0 && !error && (
        <WatchEmpty
          icon={<YoutubeLogo size={28} weight="duotone" />}
          title="Your home feed is waiting"
        >
          Follow a few channels below, or use the starter pack. Their newest videos will appear
          here, and anything you watch will be ready to resume.
        </WatchEmpty>
      )}

      {discover.map((shelf) => (
        <section
          key={shelf.category.id}
          id={`discover-${shelf.category.id}`}
          aria-label={`Discover ${shelf.category.label}`}
          className="scroll-mt-24"
        >
          <SectionHeader
            title={shelf.category.label}
            description={shelf.category.description}
            action={
              shelf.channels.length > 2 ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-sm font-semibold text-accent-strong hover:underline"
                  onClick={() => onOpenSearch(shelf.channels[0]?.title)}
                >
                  More like this
                  <ArrowRight size={15} weight="bold" />
                </button>
              ) : undefined
            }
          />
          <div className="no-scrollbar -mx-1 flex gap-4 overflow-x-auto px-1 pb-2">
            {shelf.channels.map((channel) => (
              <div key={channel.channelId} className="w-[270px] shrink-0 sm:w-[300px]">
                <ChannelCard
                  channel={channel}
                  following={followedIds.has(channel.channelId)}
                  onOpen={onOpenChannel}
                  onIgnore={() => onIgnoreChannel(channel.channelId)}
                  compact
                  className="h-full"
                />
              </div>
            ))}
          </div>
        </section>
      ))}

      {!loading && discover.length === 0 && followingCount > 0 && (
        <WatchEmpty icon={<Sparkle size={28} weight="duotone" />} title="Starter pack complete">
          You follow every curated channel. Use Search to find more German creators, or open
          Channels to manage them.
        </WatchEmpty>
      )}
    </div>
  )
}
