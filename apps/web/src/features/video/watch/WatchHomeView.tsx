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
  const featuredHistory = history[0] ?? null
  const featuredVideo = featuredHistory ? historyToVideo(featuredHistory) : (feed[0] ?? null)
  const featuredResume = featuredHistory?.positionSeconds ?? 0
  const featuredProgress = featuredHistory ? watchProgress(featuredHistory) : null
  const collage = (
    discover.flatMap((shelf) => shelf.channels).length > 0
      ? discover.flatMap((shelf) => shelf.channels)
      : STARTER_CHANNELS.filter((channel) => !ignoredIds.has(channel.channelId))
  ).slice(0, 5)

  return (
    <div className="mt-4 space-y-8">
      <section className="relative overflow-hidden rounded-[28px] border border-border bg-surface p-5 shadow-sm sm:p-8">
        {featuredVideo?.thumbnailUrl && (
          <img
            src={featuredVideo.thumbnailUrl}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-20 blur-[1px]"
          />
        )}
        <span className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-accent-soft blur-2xl" />
        <span className="pointer-events-none absolute -bottom-24 right-24 h-56 w-56 rounded-full bg-die-soft blur-3xl" />
        <span className="pointer-events-none absolute -bottom-28 left-1/3 h-52 w-52 rounded-full bg-warning-soft blur-3xl" />
        <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-accent-strong">
              <Sparkle size={14} weight="fill" />
              Dein YouTube auf Deutsch
            </span>
            <h2 className="mt-3 max-w-2xl text-[30px] font-bold leading-[1.12] tracking-tight sm:text-[38px]">
              Watch, understand, and keep the words.
            </h2>
            <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted">
              Browse public German channels and playlists without an account. Tap any subtitle line
              to learn a word, resume where you stopped, and build your own video library.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary" onClick={() => onOpenSearch()}>
                <Compass size={18} weight="bold" />
                Search YouTube
              </button>
              {!followingStarter && (
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={followingStarterBusy}
                  onClick={onFollowStarter}
                >
                  <Sparkle size={18} weight="bold" />
                  {followingStarterBusy ? 'Adding channels…' : 'Follow the starter pack'}
                </button>
              )}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-surface/70 px-2.5 py-1 text-xs font-semibold text-muted backdrop-blur-sm">
                <Users size={13} weight="bold" />
                {followingCount} followed
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-surface/70 px-2.5 py-1 text-xs font-semibold text-muted backdrop-blur-sm">
                <YoutubeLogo size={13} weight="fill" />
                {feed.length} new uploads
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-surface/70 px-2.5 py-1 text-xs font-semibold text-muted backdrop-blur-sm">
                <Sparkle size={13} weight="fill" />
                {starterTotal} starting points
              </span>
            </div>
            {discover.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {discover.map((shelf) => (
                  <a
                    key={shelf.category.id}
                    href={`#discover-${shelf.category.id}`}
                    className="rounded-full border border-border/80 bg-surface/70 px-2.5 py-1 text-xs font-semibold text-muted backdrop-blur-sm transition-colors hover:border-accent/40 hover:text-text"
                  >
                    {shelf.category.label}
                  </a>
                ))}
              </div>
            )}
          </div>

          <div>
            {featuredVideo ? (
              <button
                type="button"
                onClick={() => onPlay(featuredVideo, featuredResume)}
                aria-label={`${featuredResume > 0 ? 'Resume' : 'Watch'} ${featuredVideo.title}`}
                className="group relative block w-full overflow-hidden rounded-2xl border border-white/10 bg-black/30 text-left shadow-lg"
              >
                <img
                  src={featuredVideo.thumbnailUrl}
                  alt=""
                  className="aspect-video w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                />
                <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-black/5" />
                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition group-hover:scale-110 group-hover:bg-red-600">
                    <PlayCircle size={34} weight="fill" />
                  </span>
                </span>
                <span className="absolute inset-x-0 bottom-0 block p-4 pb-5 text-white">
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/65">
                    {featuredResume > 0 ? 'Continue watching' : 'Fresh from your feed'}
                  </span>
                  <span className="mt-1 line-clamp-2 block text-sm font-bold leading-snug">
                    {featuredVideo.title}
                  </span>
                  <span className="mt-1 block truncate text-xs text-white/70">
                    {featuredVideo.channelTitle}
                  </span>
                  {featuredProgress !== null && (
                    <span className="mt-2 block h-1 overflow-hidden rounded-full bg-white/25">
                      <span
                        className="block h-full rounded-full bg-red-500"
                        style={{ width: `${Math.round(featuredProgress * 100)}%` }}
                      />
                    </span>
                  )}
                </span>
              </button>
            ) : (
              <div className="flex flex-col justify-center rounded-2xl border border-border/70 bg-surface/80 p-4 backdrop-blur-sm">
                <div className="flex -space-x-3">
                  {collage.map((channel) => (
                    <span
                      key={channel.channelId}
                      className="h-10 w-10 overflow-hidden rounded-full border-2 border-surface bg-surface-2 shadow-sm"
                      title={channel.title}
                    >
                      {channel.avatarUrl ? (
                        <img
                          src={channel.avatarUrl}
                          alt=""
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-xs font-bold text-muted">
                          {channel.title.slice(0, 1)}
                        </span>
                      )}
                    </span>
                  ))}
                </div>
                <p className="mt-3 text-sm font-bold">Curated German channels</p>
                <p className="text-xs leading-relaxed text-muted">
                  News, science, history and everyday knowledge — all public.
                </p>
                <button
                  type="button"
                  className="mt-3 inline-flex items-center gap-1 self-start text-xs font-semibold text-accent-strong hover:underline"
                  onClick={onOpenChannels}
                >
                  Browse channels
                  <ArrowRight size={13} weight="bold" />
                </button>
              </div>
            )}
          </div>
        </div>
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
            description="The creators you follow, one tap away."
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
            description="Server-synced resume points across this and your other devices."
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
            description="Fresh uploads from the channels you follow, newest first."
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

      {!loading && discover.length > 0 && (
        <section className="flex flex-col items-start justify-between gap-4 rounded-3xl border border-border bg-gradient-to-br from-surface via-surface to-accent-soft/40 p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Looking for something specific?</h2>
            <p className="mt-1 text-sm text-muted">
              Search every public video, channel and playlist, or tune the channels in your feed.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={() => onOpenSearch()}>
              <Compass size={17} weight="bold" />
              Search YouTube
            </button>
            <button type="button" className="btn btn-outline" onClick={onOpenChannels}>
              <Users size={17} weight="bold" />
              Manage channels
            </button>
          </div>
        </section>
      )}

      {!loading && discover.length === 0 && followingCount > 0 && (
        <WatchEmpty icon={<Sparkle size={28} weight="duotone" />} title="Starter pack complete">
          You follow every curated channel. Use Search to find more German creators, or open
          Channels to manage them.
        </WatchEmpty>
      )}
    </div>
  )
}
