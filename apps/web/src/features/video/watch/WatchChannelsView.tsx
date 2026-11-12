import { useState } from 'react'
import { Compass, Link as LinkIcon, Plus, Sparkle, Users, X, EyeSlash } from '@phosphor-icons/react'
import {
  STARTER_CHANNELS,
  YOUTUBE_CATEGORIES,
  type FollowedChannel,
  type YoutubeCategoryId,
  type YoutubeChannelSummary,
} from '@wortschatz/shared'
import { useFollowChannelMutation, useLazyResolveYoutubeChannelQuery } from '../../api/apiSlice'
import { ClampedText } from '../../../components/ui/ClampedText'
import { ChannelCard, WatchEmpty } from './cards'

interface WatchChannelsViewProps {
  channels: FollowedChannel[]
  loading: boolean
  error: boolean
  followedIds: Set<string>
  ignoredIds: Set<string>
  followingStarterBusy: boolean
  /** Whether the curated starter suggestions are shown at all. */
  showStarterSuggestions: boolean
  onOpenChannel: (channelId: string) => void
  onFollowStarter: () => void
  onIgnoreChannel: (channelId: string) => void
  onRestoreChannel: (channelId: string) => void
  /** Removes the whole suggestion shelf, including hidden-channel restore. */
  onHideStarterSuggestions: () => void
}

/** The channels you follow, ready to open or unfollow. */
export function WatchChannelsView({
  channels,
  loading,
  error,
  followedIds,
  ignoredIds,
  followingStarterBusy,
  showStarterSuggestions,
  onOpenChannel,
  onFollowStarter,
  onIgnoreChannel,
  onRestoreChannel,
  onHideStarterSuggestions,
}: WatchChannelsViewProps) {
  const [channelLink, setChannelLink] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [resolved, setResolved] = useState<YoutubeChannelSummary | null>(null)
  const [category, setCategory] = useState<'all' | YoutubeCategoryId>('all')
  const [resolveChannel, resolveState] = useLazyResolveYoutubeChannelQuery()
  const [followChannel, followState] = useFollowChannelMutation()
  const busy = resolveState.isFetching || followState.isLoading

  const suggested = showStarterSuggestions
    ? STARTER_CHANNELS.filter(
        (channel) => !followedIds.has(channel.channelId) && !ignoredIds.has(channel.channelId),
      )
    : []
  const hidden = showStarterSuggestions
    ? STARTER_CHANNELS.filter((channel) => ignoredIds.has(channel.channelId))
    : []
  const filteredSuggested =
    category === 'all' ? suggested : suggested.filter((channel) => channel.category === category)

  async function addChannel(): Promise<void> {
    const value = channelLink.trim()
    if (!value) return
    setStatus(null)
    setResolved(null)
    try {
      const { channel } = await resolveChannel(value).unwrap()
      if (followedIds.has(channel.channelId)) {
        setStatus(`${channel.title} is already in your channels.`)
        return
      }
      setResolved(channel)
    } catch {
      setStatus('That channel could not be found. Paste its YouTube URL or @handle.')
    }
  }

  /** The curated suggestions live on this page, below the add form. */
  function showSuggestions(): void {
    document
      .getElementById('suggested-channels')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function confirmFollow(): Promise<void> {
    if (!resolved) return
    setStatus(null)
    try {
      await followChannel({
        channelId: resolved.channelId,
        title: resolved.title || undefined,
        handle: resolved.handle || undefined,
        avatarUrl: resolved.avatarUrl || undefined,
        bannerUrl: resolved.bannerUrl || undefined,
        description: resolved.description || undefined,
        subscriberText: resolved.subscriberText || undefined,
        category: resolved.category,
      }).unwrap()
      setStatus(`${resolved.title} was added with its photo and latest uploads.`)
      setResolved(null)
      setChannelLink('')
    } catch {
      setStatus('That channel could not be added. Try again in a moment.')
    }
  }

  return (
    <div className="mt-4 space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Your channels</h2>
          <p className="mt-0.5 text-sm text-muted">
            {loading
              ? 'Loading your follows…'
              : `${channels.length} channel${channels.length === 1 ? '' : 's'} · anonymous, no Google sign-in`}
          </p>
        </div>
        {suggested.length > 0 && (
          <button
            type="button"
            className="btn btn-outline min-h-9 px-3 text-sm"
            onClick={showSuggestions}
          >
            <Compass size={16} weight="bold" />
            Suggested channels
          </button>
        )}
      </div>

      <section className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold">Add a channel</h3>
            <p className="mt-0.5 text-sm text-muted">
              Paste a channel URL or @handle. We fetch the avatar, banner and newest videos before
              you follow.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-bold text-accent-strong">
            <Users size={14} weight="bold" />
            Public YouTube
          </span>
        </div>
        <form
          className="mt-3 flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault()
            void addChannel()
          }}
        >
          <label className="min-w-0 flex-1">
            <span className="sr-only">Channel link or handle</span>
            <input
              className="field"
              value={channelLink}
              placeholder="https://youtube.com/@tagesschau or @KurzgesagtDE"
              onChange={(event) => setChannelLink(event.target.value)}
              aria-label="Channel link or handle"
            />
          </label>
          <button
            type="submit"
            className="btn btn-primary shrink-0"
            disabled={busy || !channelLink.trim()}
          >
            {resolveState.isFetching ? (
              'Finding…'
            ) : (
              <>
                <Plus size={17} weight="bold" />
                Add channel
              </>
            )}
          </button>
        </form>
        {status && (
          <p role="status" className="mt-2 flex items-center gap-1.5 text-sm text-muted">
            <LinkIcon size={15} weight="bold" />
            {status}
          </p>
        )}

        {resolved && (
          <div className="mt-4 overflow-hidden rounded-2xl border border-accent/30 bg-surface shadow-sm">
            <div className="relative h-24 overflow-hidden bg-surface-2">
              {resolved.bannerUrl ? (
                <img
                  src={resolved.bannerUrl}
                  alt=""
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
              ) : (
                <div className="h-full w-full bg-gradient-to-br from-accent-soft via-surface-2 to-die-soft" />
              )}
              <span className="absolute inset-0 bg-gradient-to-t from-black/45 to-transparent" />
              <button
                type="button"
                aria-label="Dismiss channel preview"
                className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur transition hover:bg-black/70"
                onClick={() => setResolved(null)}
              >
                <X size={15} weight="bold" />
              </button>
            </div>
            <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
              <span className="-mt-10 block h-16 w-16 shrink-0 overflow-hidden rounded-full border-4 border-surface bg-surface-2 shadow-sm sm:-mt-12">
                {resolved.avatarUrl ? (
                  <img
                    src={resolved.avatarUrl}
                    alt=""
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-muted">
                    <Users size={22} />
                  </span>
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-bold">{resolved.title}</p>
                <p className="truncate text-xs text-muted">
                  {[resolved.handle, resolved.subscriberText].filter(Boolean).join(' · ')}
                </p>
                {resolved.description && (
                  <ClampedText
                    text={resolved.description}
                    lines={2}
                    className="mt-1 text-xs leading-relaxed text-muted"
                  />
                )}
              </div>
              <button
                type="button"
                className="btn btn-primary shrink-0"
                disabled={followState.isLoading}
                onClick={() => void confirmFollow()}
              >
                <Plus size={17} weight="bold" />
                {followState.isLoading ? 'Adding…' : 'Follow channel'}
              </button>
            </div>
          </div>
        )}
      </section>

      {!loading && suggested.length > 0 && (
        <section
          id="suggested-channels"
          aria-label="Suggested channels"
          className="scroll-mt-24 space-y-3"
        >
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold tracking-tight">Suggested for you</h3>
              <p className="mt-0.5 text-sm text-muted">
                The best German news, science, history and learning channels — with real photos.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn btn-ghost min-h-9 px-2.5 text-sm text-muted hover:text-danger"
                onClick={onHideStarterSuggestions}
              >
                <X size={15} weight="bold" />
                Remove suggestions
              </button>
              <button
                type="button"
                className="btn btn-outline min-h-9 px-3 text-sm"
                disabled={followingStarterBusy}
                onClick={onFollowStarter}
              >
                <Sparkle size={16} weight="bold" />
                {followingStarterBusy ? 'Adding channels…' : `Follow all ${suggested.length}`}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={category === 'all'}
              className={[
                'rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                category === 'all'
                  ? 'border-accent bg-accent-soft text-accent-strong'
                  : 'border-border bg-surface text-muted hover:text-text',
              ].join(' ')}
              onClick={() => setCategory('all')}
            >
              All
            </button>
            {YOUTUBE_CATEGORIES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={category === item.id}
                className={[
                  'rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                  category === item.id
                    ? 'border-accent bg-accent-soft text-accent-strong'
                    : 'border-border bg-surface text-muted hover:text-text',
                ].join(' ')}
                onClick={() => setCategory(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {filteredSuggested.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredSuggested.map((channel) => (
                <ChannelCard
                  key={channel.channelId}
                  channel={channel}
                  following={false}
                  onOpen={onOpenChannel}
                  onIgnore={() => onIgnoreChannel(channel.channelId)}
                  compact
                />
              ))}
            </div>
          ) : (
            <p className="rounded-2xl border border-dashed border-border bg-surface-2/60 p-4 text-sm text-muted">
              You already follow every suggested channel in this topic.
            </p>
          )}
        </section>
      )}

      {hidden.length > 0 && (
        <section aria-label="Hidden recommendations" className="space-y-3">
          <div>
            <h3 className="text-lg font-bold tracking-tight">Hidden recommendations</h3>
            <p className="mt-0.5 text-sm text-muted">
              These channels no longer appear in suggestions or related videos.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {hidden.map((channel) => (
              <button
                key={channel.channelId}
                type="button"
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-muted transition hover:border-accent/40 hover:text-text"
                onClick={() => onRestoreChannel(channel.channelId)}
              >
                <EyeSlash size={13} weight="bold" />
                {channel.title}
                <span className="text-accent-strong">Restore</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {error && (
        <div className="rounded-2xl border border-danger/30 bg-danger-soft/50 p-4 text-sm">
          <p className="font-semibold">Your followed channels could not be loaded.</p>
          <p className="mt-0.5 text-muted">Check the connection and reload this page.</p>
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <div
              key={index}
              className="h-64 animate-pulse rounded-2xl border border-border bg-surface-2"
            />
          ))}
        </div>
      )}

      {!loading && !error && channels.length === 0 && (
        <WatchEmpty icon={<Users size={28} weight="duotone" />} title="No channels followed yet">
          Follow public German channels from the suggestions below or search. Their uploads will
          land in your home feed, and you can unfollow at any time.
          {suggested.length > 0 && (
            <div className="mt-4 flex justify-center">
              <button type="button" className="btn btn-primary" onClick={showSuggestions}>
                <Compass size={18} weight="bold" />
                See suggested channels
              </button>
            </div>
          )}
        </WatchEmpty>
      )}

      {!loading && channels.length > 0 && (
        <section aria-label="Followed channels">
          <div className="mb-3">
            <h3 className="text-lg font-bold tracking-tight">Following</h3>
            <p className="mt-0.5 text-sm text-muted">Open a channel or unfollow it here.</p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {channels.map((channel) => (
              <ChannelCard
                key={channel.channelId}
                channel={channel}
                following={followedIds.has(channel.channelId)}
                onOpen={onOpenChannel}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
