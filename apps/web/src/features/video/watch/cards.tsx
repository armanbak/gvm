import { useState, type ReactNode } from 'react'
import {
  BookmarkSimple,
  Check,
  Clock,
  EyeSlash,
  List,
  Play,
  Plus,
  Trash,
  Users,
} from '@phosphor-icons/react'
import type {
  FollowChannelRequest,
  WatchHistoryItem,
  YoutubeChannelSummary,
  YoutubePlaylistSummary,
  YoutubeVideoSummary,
} from '@wortschatz/shared'
import { useFollowChannelMutation, useUnfollowChannelMutation } from '../../api/apiSlice'

/** "3 days ago" in the interface language, with a graceful fallback. */
export function relativeDate(iso: string | null, fallback: string | null = null): string {
  if (!iso) return fallback ?? ''
  const timestamp = Date.parse(iso)
  if (!Number.isFinite(timestamp)) return fallback ?? ''
  const diff = Date.now() - timestamp
  if (diff < 60_000) return 'just now'
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days} ${days === 1 ? 'day' : 'days'} ago`
  return new Date(timestamp).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: new Date(timestamp).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  })
}

export function durationLabel(video: YoutubeVideoSummary): string | null {
  return video.durationText ?? (video.durationSeconds ? formatSeconds(video.durationSeconds) : null)
}

export function formatSeconds(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
    : `${minutes}:${String(rest).padStart(2, '0')}`
}

export function watchProgress(item: WatchHistoryItem): number | null {
  if (!item.durationSeconds || item.durationSeconds <= 0) return null
  return Math.min(1, Math.max(0, item.positionSeconds / item.durationSeconds))
}

/** A history row as a normal video summary, so the same cards can render it. */
export function historyToVideo(item: WatchHistoryItem): YoutubeVideoSummary {
  return {
    videoId: item.videoId,
    title: item.title,
    channelId: item.channelId,
    channelTitle: item.channelTitle,
    channelAvatarUrl: null,
    thumbnailUrl: item.thumbnailUrl,
    durationText: item.durationText,
    durationSeconds: item.durationSeconds,
    viewCountText: null,
    publishedText: null,
    publishedAt: null,
  }
}

interface VideoCardProps {
  video: YoutubeVideoSummary
  onPlay: (video: YoutubeVideoSummary, resumeSeconds?: number) => void
  /** History cards draw a red progress line and a remove action. */
  progress?: number | null
  onRemove?: () => void
  className?: string
}

/** YouTube-style video tile: big thumbnail, duration, avatar and two-line title. */
export function VideoCard({
  video,
  onPlay,
  progress = null,
  onRemove,
  className = '',
}: VideoCardProps) {
  const duration = durationLabel(video)
  return (
    <article className={`group min-w-0 ${className}`}>
      <div className="relative">
        <button
          type="button"
          onClick={() => onPlay(video)}
          className="relative block w-full overflow-hidden rounded-2xl bg-surface-2 text-left shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          aria-label={`Play ${video.title}`}
        >
          <img
            src={video.thumbnailUrl}
            alt=""
            loading="lazy"
            className="aspect-video w-full object-cover transition-transform duration-500 group-hover:scale-[1.035]"
          />
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm">
              <Play size={20} weight="fill" />
            </span>
          </span>
          {duration && (
            <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] font-bold leading-tight text-white">
              {duration}
            </span>
          )}
          {progress !== null && progress > 0 && (
            <span className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
              <span
                className="block h-full bg-[#f04444]"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </span>
          )}
        </button>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${video.title} from history`}
            className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white opacity-0 backdrop-blur-sm transition-opacity hover:bg-black/85 focus-visible:opacity-100 group-hover:opacity-100"
          >
            <Trash size={15} weight="bold" />
          </button>
        )}
      </div>
      <div className="mt-2.5 flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 hidden h-8 w-8 shrink-0 overflow-hidden rounded-full bg-surface-2 sm:block">
          {video.channelAvatarUrl ? (
            <img
              src={video.channelAvatarUrl}
              alt=""
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-muted">
              <Users size={15} />
            </span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onPlay(video)}
            title={video.title}
            className="line-clamp-2 text-left text-[15px] font-semibold leading-snug hover:text-accent-strong"
          >
            {video.title}
          </button>
          <p className="mt-0.5 truncate text-[13px] text-muted">
            {video.channelTitle || 'YouTube'}
          </p>
          <p className="truncate text-[13px] text-muted">
            {[video.viewCountText, relativeDate(video.publishedAt, video.publishedText)]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>
    </article>
  )
}

export function VideoGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-7 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
  )
}

interface VideoRowProps {
  video: YoutubeVideoSummary
  onPlay: (video: YoutubeVideoSummary) => void
  onOpenChannel?: (channelId: string) => void
}

/** Wide search result: thumbnail left, text right, like YouTube search. */
export function VideoRow({ video, onPlay, onOpenChannel }: VideoRowProps) {
  const duration = durationLabel(video)
  return (
    <article className="group flex min-w-0 flex-col gap-3 sm:flex-row">
      <button
        type="button"
        onClick={() => onPlay(video)}
        className="relative block w-full shrink-0 overflow-hidden rounded-2xl bg-surface-2 text-left sm:w-[300px]"
        aria-label={`Play ${video.title}`}
      >
        <img
          src={video.thumbnailUrl}
          alt=""
          loading="lazy"
          className="aspect-video w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
        {duration && (
          <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] font-bold text-white">
            {duration}
          </span>
        )}
      </button>
      <div className="min-w-0 flex-1 py-0.5">
        <button
          type="button"
          onClick={() => onPlay(video)}
          className="line-clamp-2 text-left text-lg font-semibold leading-snug hover:text-accent-strong"
        >
          {video.title}
        </button>
        <p className="mt-1 text-[13px] text-muted">
          {[video.viewCountText, relativeDate(video.publishedAt, video.publishedText)]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <button
          type="button"
          className="mt-2 flex items-center gap-2 text-left text-[13px] text-muted hover:text-text"
          onClick={() => {
            if (onOpenChannel && video.channelId) onOpenChannel(video.channelId)
            else onPlay(video)
          }}
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-2 text-[10px] font-bold text-muted">
            {video.channelAvatarUrl ? (
              <img
                src={video.channelAvatarUrl}
                alt=""
                className="h-full w-full object-cover"
                loading="lazy"
              />
            ) : (
              (video.channelTitle || 'YouTube').slice(0, 1).toUpperCase()
            )}
          </span>
          {video.channelTitle || 'YouTube'}
        </button>
      </div>
    </article>
  )
}

interface FollowButtonProps {
  channel: FollowChannelRequest
  following: boolean
  className?: string
  compact?: boolean
}

/** Empty strings would fail the worker's optional min-length validation. */
function followPayload(channel: FollowChannelRequest): FollowChannelRequest {
  const payload: FollowChannelRequest = { channelId: channel.channelId }
  if (channel.title?.trim()) payload.title = channel.title.trim()
  if (channel.handle?.trim()) payload.handle = channel.handle.trim()
  if (channel.avatarUrl?.trim()) payload.avatarUrl = channel.avatarUrl
  if (channel.bannerUrl?.trim()) payload.bannerUrl = channel.bannerUrl
  if (channel.description?.trim()) payload.description = channel.description.trim()
  if (channel.subscriberText?.trim()) payload.subscriberText = channel.subscriberText.trim()
  if (channel.category) payload.category = channel.category
  return payload
}

/** Follow/unfollow is anonymous: it only writes a D1 row for the local user. */
export function FollowButton({
  channel,
  following,
  className = '',
  compact = false,
}: FollowButtonProps) {
  const [follow, followState] = useFollowChannelMutation()
  const [unfollow, unfollowState] = useUnfollowChannelMutation()
  const [problem, setProblem] = useState(false)
  const busy = followState.isLoading || unfollowState.isLoading
  const label = channel.title || 'this channel'
  return (
    <button
      type="button"
      className={[
        compact
          ? 'inline-flex min-h-8 items-center gap-1 rounded-full px-3 text-xs font-bold'
          : 'inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold',
        following
          ? 'border border-border bg-surface-2 text-muted hover:text-text'
          : 'bg-text text-bg hover:opacity-90',
        className,
      ].join(' ')}
      aria-label={`${following ? 'Unfollow' : 'Follow'} ${label}`}
      disabled={busy}
      onClick={() => {
        setProblem(false)
        const action = following ? unfollow(channel.channelId) : follow(followPayload(channel))
        void action.unwrap().catch(() => setProblem(true))
      }}
    >
      {following ? <Check size={14} weight="bold" /> : <Plus size={14} weight="bold" />}
      {busy ? 'Saving…' : problem ? 'Try again' : following ? 'Following' : 'Follow'}
    </button>
  )
}

interface ChannelCardProps {
  channel: YoutubeChannelSummary
  following: boolean
  onOpen: (channelId: string) => void
  compact?: boolean
  className?: string
  /** Hides the channel from recommendations without unfollowing it. */
  onIgnore?: () => void
}

/** Channel tile with the real banner/avatar, usable in Discover and search. */
export function ChannelCard({
  channel,
  following,
  onOpen,
  compact = false,
  className = '',
  onIgnore,
}: ChannelCardProps) {
  return (
    <article
      className={`group relative overflow-hidden rounded-2xl border border-border bg-surface shadow-sm transition-colors hover:border-accent/40 ${className}`}
    >
      {onIgnore && (
        <button
          type="button"
          className="absolute right-2 top-2 z-10 flex size-8 items-center justify-center rounded-full bg-black/45 text-white opacity-0 backdrop-blur transition hover:bg-black/70 focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
          aria-label={`Hide ${channel.title} from recommendations`}
          title="Not interested"
          onClick={onIgnore}
        >
          <EyeSlash size={15} weight="bold" />
        </button>
      )}
      <button
        type="button"
        onClick={() => onOpen(channel.channelId)}
        className="block w-full text-left"
        aria-label={`Open ${channel.title}`}
      >
        <span
          className={`relative block ${compact ? 'h-16' : 'h-24'} overflow-hidden bg-surface-2`}
        >
          {channel.bannerUrl ? (
            <img
              src={channel.bannerUrl}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-accent-soft via-surface-2 to-die-soft text-accent-strong">
              <Users size={28} weight="duotone" />
            </span>
          )}
          <span className="absolute inset-0 bg-gradient-to-t from-black/25 to-transparent" />
        </span>
        <span className="relative -mt-7 ml-4 block h-14 w-14 overflow-hidden rounded-full border-4 border-surface bg-surface-2">
          {channel.avatarUrl ? (
            <img
              src={channel.avatarUrl}
              alt=""
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-muted">
              <Users size={20} />
            </span>
          )}
        </span>
        <span className={`block ${compact ? 'px-4 pb-2 pt-1.5' : 'px-4 pb-2 pt-2'}`}>
          <span className="block truncate text-[15px] font-bold">{channel.title}</span>
          <span className="mt-0.5 block truncate text-xs text-muted">
            {channel.handle || 'YouTube channel'}
          </span>
          {!compact && (
            <span className="mt-1 line-clamp-2 block text-[13px] leading-snug text-muted">
              {channel.description}
            </span>
          )}
        </span>
      </button>
      <div className="flex items-center justify-between gap-2 px-4 pb-4 pt-2">
        <span className="truncate text-xs text-muted">
          {channel.subscriberText || 'Public YouTube channel'}
        </span>
        <FollowButton
          channel={{
            channelId: channel.channelId,
            title: channel.title,
            handle: channel.handle,
            avatarUrl: channel.avatarUrl,
            bannerUrl: channel.bannerUrl,
            description: channel.description,
            subscriberText: channel.subscriberText,
            category: channel.category,
          }}
          following={following}
          compact
        />
      </div>
    </article>
  )
}

interface PlaylistCardProps {
  playlist:
    | YoutubePlaylistSummary
    | {
        playlistId: string
        title: string
        thumbnailUrl?: string | null
        channelTitle?: string | null
        videoCountText?: string | null
      }
  onOpen: (playlistId: string) => void
  /** One-tap save from search and channel shelves. */
  onSave?: () => void
  saved?: boolean
  onDelete?: () => void
  className?: string
}

export function PlaylistCard({
  playlist,
  onOpen,
  onSave,
  saved = false,
  onDelete,
  className = '',
}: PlaylistCardProps) {
  const channel = 'channelTitle' in playlist ? playlist.channelTitle : null
  const count = 'videoCountText' in playlist ? playlist.videoCountText : null
  return (
    <article className={`group min-w-0 ${className}`}>
      <div className="relative">
        <button
          type="button"
          onClick={() => onOpen(playlist.playlistId)}
          className="block w-full overflow-hidden rounded-2xl border border-border bg-surface-2 text-left"
          aria-label={`Open playlist ${playlist.title}`}
        >
          <span className="relative flex aspect-video w-full items-center justify-center overflow-hidden bg-gradient-to-br from-accent-soft via-surface-2 to-warning-soft">
            {playlist.thumbnailUrl ? (
              <img
                src={playlist.thumbnailUrl}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
            ) : (
              <List size={36} weight="duotone" className="text-accent-strong" />
            )}
            <span className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/75 to-transparent px-3 pb-2 pt-8 text-xs font-bold text-white">
              <span className="inline-flex items-center gap-1">
                <List size={14} weight="bold" />
                Playlist
              </span>
              {count && <span>{count}</span>}
            </span>
          </span>
        </button>
        {onSave && (
          <button
            type="button"
            onClick={onSave}
            disabled={saved}
            aria-label={saved ? `${playlist.title} is saved` : `Save ${playlist.title}`}
            className={[
              'absolute right-2 top-2 inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 text-xs font-bold backdrop-blur-sm transition',
              saved ? 'bg-white/90 text-emerald-700' : 'bg-black/65 text-white hover:bg-black/85',
            ].join(' ')}
          >
            {saved ? <Check size={13} weight="bold" /> : <BookmarkSimple size={13} weight="bold" />}
            {saved ? 'Saved' : 'Save'}
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Remove ${playlist.title} from saved playlists`}
            className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white opacity-0 backdrop-blur-sm hover:bg-black/85 focus-visible:opacity-100 group-hover:opacity-100"
          >
            <Trash size={15} weight="bold" />
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => onOpen(playlist.playlistId)}
        className="mt-2 line-clamp-2 block w-full text-left text-[15px] font-semibold leading-snug hover:text-accent-strong"
      >
        {playlist.title}
      </button>
      <p className="mt-0.5 truncate text-[13px] text-muted">{channel || 'Saved playlist'}</p>
    </article>
  )
}

export function SectionHeader({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <div className="min-w-0">
        <h2 className="text-xl font-bold tracking-tight">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function WatchEmpty({
  icon,
  title,
  children,
}: {
  icon?: ReactNode
  title: string
  children?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface-2/60 px-6 py-14 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface text-accent-strong shadow-sm">
        {icon ?? <Clock size={26} weight="duotone" />}
      </span>
      <h3 className="mt-4 text-lg font-bold">{title}</h3>
      {children && <div className="mt-1 max-w-md text-sm text-muted">{children}</div>}
    </div>
  )
}

export function VideoSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="animate-pulse">
          <div className="aspect-video rounded-2xl bg-surface-2" />
          <div className="mt-3 h-4 w-4/5 rounded bg-surface-2" />
          <div className="mt-2 h-3 w-1/2 rounded bg-surface-2" />
        </div>
      ))}
    </div>
  )
}
