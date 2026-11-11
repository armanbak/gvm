import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowSquareOut, List, Users } from '@phosphor-icons/react'
import type {
  YoutubeChannelSummary,
  YoutubePlaylistSummary,
  YoutubeVideoSummary,
} from '@wortschatz/shared'
import { useGetYoutubeChannelQuery, useLazyGetYoutubeChannelQuery } from '../../api/apiSlice'
import { ClampedText } from '../../../components/ui/ClampedText'
import {
  FollowButton,
  PlaylistCard,
  VideoCard,
  VideoGrid,
  VideoSkeleton,
  WatchEmpty,
} from './cards'

interface WatchChannelViewProps {
  channelId: string
  following: boolean
  savedPlaylistIds: Set<string>
  onBack: () => void
  onPlay: (video: YoutubeVideoSummary) => void
  onOpenPlaylist: (playlistId: string) => void
  onSavePlaylist: (playlist: YoutubePlaylistSummary) => void
}

function uniqueVideos(videos: YoutubeVideoSummary[]): YoutubeVideoSummary[] {
  const seen = new Set<string>()
  return videos.filter((video) => {
    if (seen.has(video.videoId)) return false
    seen.add(video.videoId)
    return true
  })
}

function uniquePlaylists(playlists: YoutubePlaylistSummary[]): YoutubePlaylistSummary[] {
  const seen = new Set<string>()
  return playlists.filter((playlist) => {
    if (seen.has(playlist.playlistId)) return false
    seen.add(playlist.playlistId)
    return true
  })
}

/** A public channel page: banner, follow action, latest videos and playlists. */
export function WatchChannelView({
  channelId,
  following,
  savedPlaylistIds,
  onBack,
  onPlay,
  onOpenPlaylist,
  onSavePlaylist,
}: WatchChannelViewProps) {
  const [tab, setTab] = useState<'videos' | 'playlists' | 'about'>('videos')
  const [channel, setChannel] = useState<YoutubeChannelSummary | null>(null)
  const [extraVideos, setExtraVideos] = useState<YoutubeVideoSummary[]>([])
  const [extraPlaylists, setExtraPlaylists] = useState<YoutubePlaylistSummary[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const queryTab = tab === 'about' ? 'videos' : tab
  const { data, isLoading, isFetching, error } = useGetYoutubeChannelQuery({
    channelId,
    tab: queryTab,
  })
  const [loadMore, loadState] = useLazyGetYoutubeChannelQuery()

  useEffect(() => {
    setExtraVideos([])
    setExtraPlaylists([])
    setNextCursor(null)
  }, [channelId, tab])

  useEffect(() => {
    if (!data) return
    if (data.channel) setChannel(data.channel)
    setNextCursor(data.nextCursor)
  }, [data])

  const videos = uniqueVideos([...(data?.videos ?? []), ...extraVideos])
  const playlists = uniquePlaylists([...(data?.playlists ?? []), ...extraPlaylists])

  async function handleLoadMore(): Promise<void> {
    if (!nextCursor) return
    try {
      const page = await loadMore({ channelId, tab: queryTab, cursor: nextCursor }).unwrap()
      if (tab === 'videos') setExtraVideos((previous) => [...previous, ...page.videos])
      else setExtraPlaylists((previous) => [...previous, ...page.playlists])
      setNextCursor(page.nextCursor)
    } catch {
      /* keep the existing page; a retry is just another tap */
    }
  }

  if (isLoading && !channel) {
    return (
      <div className="mt-4 space-y-5">
        <div className="h-40 animate-pulse rounded-3xl bg-surface-2 sm:h-56" />
        <div className="flex items-center gap-4">
          <div className="h-24 w-24 animate-pulse rounded-full bg-surface-2" />
          <div className="space-y-2">
            <div className="h-5 w-56 animate-pulse rounded bg-surface-2" />
            <div className="h-3 w-36 animate-pulse rounded bg-surface-2" />
          </div>
        </div>
        <VideoSkeleton count={6} />
      </div>
    )
  }

  if (error || !channel) {
    return (
      <div className="mt-4">
        <WatchEmpty
          icon={<Users size={28} weight="duotone" />}
          title="This channel could not be loaded"
        >
          YouTube may be rate-limiting the request. Go back and try again in a moment.
          <div className="mt-4 flex justify-center">
            <button type="button" className="btn btn-outline" onClick={onBack}>
              <ArrowLeft size={17} weight="bold" />
              Back
            </button>
          </div>
        </WatchEmpty>
      </div>
    )
  }

  return (
    <div className="mt-4 space-y-6">
      <button
        type="button"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-text"
        onClick={onBack}
      >
        <ArrowLeft size={16} weight="bold" />
        Back
      </button>

      <section className="overflow-hidden rounded-3xl border border-border bg-surface shadow-sm">
        <div className="relative h-28 overflow-hidden bg-gradient-to-br from-accent-soft via-surface-2 to-die-soft sm:h-40">
          {channel.bannerUrl && (
            <img
              src={channel.bannerUrl}
              alt=""
              className="h-full w-full object-cover"
              loading="lazy"
            />
          )}
          <span className="absolute inset-0 bg-gradient-to-t from-black/35 to-transparent" />
        </div>
        <div className="relative px-5 pb-5 sm:px-7 sm:pb-6">
          <div className="-mt-12 flex flex-col gap-4 sm:-mt-14 sm:flex-row sm:items-end">
            <span className="relative h-24 w-24 shrink-0 overflow-hidden rounded-full border-4 border-surface bg-surface-2 shadow-md sm:h-28 sm:w-28">
              {channel.avatarUrl ? (
                <img src={channel.avatarUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-muted">
                  <Users size={32} />
                </span>
              )}
            </span>
            <div className="min-w-0 flex-1 pb-1">
              <h2 className="truncate text-2xl font-bold tracking-tight">{channel.title}</h2>
              <p className="mt-0.5 text-sm text-muted">
                {[channel.handle, channel.subscriberText].filter(Boolean).join(' · ')}
              </p>
            </div>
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
            />
          </div>
          {channel.description && (
            <ClampedText
              text={channel.description}
              lines={3}
              preserveLines
              className="mt-4 max-w-3xl text-sm leading-relaxed text-muted"
            />
          )}
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-2">
        <div className="flex gap-1">
          <button
            type="button"
            className={[
              'rounded-full px-4 py-2 text-sm font-bold transition-colors',
              tab === 'videos' ? 'bg-accent-soft text-accent-strong' : 'text-muted hover:text-text',
            ].join(' ')}
            aria-pressed={tab === 'videos'}
            onClick={() => setTab('videos')}
          >
            Videos
          </button>
          <button
            type="button"
            className={[
              'rounded-full px-4 py-2 text-sm font-bold transition-colors',
              tab === 'playlists'
                ? 'bg-accent-soft text-accent-strong'
                : 'text-muted hover:text-text',
            ].join(' ')}
            aria-pressed={tab === 'playlists'}
            onClick={() => setTab('playlists')}
          >
            Playlists
          </button>
          <button
            type="button"
            className={[
              'rounded-full px-4 py-2 text-sm font-bold transition-colors',
              tab === 'about' ? 'bg-accent-soft text-accent-strong' : 'text-muted hover:text-text',
            ].join(' ')}
            aria-pressed={tab === 'about'}
            onClick={() => setTab('about')}
          >
            About
          </button>
        </div>
        {isFetching && <span className="text-xs font-semibold text-muted">Updating…</span>}
      </div>

      {tab === 'videos' && (
        <>
          {videos.length > 0 ? (
            <VideoGrid>
              {videos.map((video) => (
                <VideoCard key={video.videoId} video={video} onPlay={onPlay} />
              ))}
            </VideoGrid>
          ) : (
            <WatchEmpty title="No public videos">
              This channel has no videos on its public tab right now.
            </WatchEmpty>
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
        </>
      )}

      {tab === 'playlists' && (
        <>
          {playlists.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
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
          ) : (
            <WatchEmpty icon={<List size={28} weight="duotone" />} title="No public playlists">
              YouTube did not return any playlists for this channel.
            </WatchEmpty>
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
        </>
      )}

      {tab === 'about' && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <h3 className="text-lg font-bold">About this channel</h3>
            {channel.description ? (
              <ClampedText
                text={channel.description}
                lines={6}
                preserveLines
                className="mt-2 text-sm leading-relaxed text-muted"
              />
            ) : (
              <p className="mt-2 text-sm leading-relaxed text-muted">
                This public channel has no description.
              </p>
            )}
          </section>
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <h3 className="text-lg font-bold">Details</h3>
            <dl className="mt-3 space-y-3 text-sm">
              <div>
                <dt className="muted-label">Handle</dt>
                <dd className="mt-0.5 font-semibold">{channel.handle || '—'}</dd>
              </div>
              <div>
                <dt className="muted-label">Subscribers</dt>
                <dd className="mt-0.5 font-semibold">{channel.subscriberText || 'Not public'}</dd>
              </div>
              <div>
                <dt className="muted-label">Category</dt>
                <dd className="mt-0.5 font-semibold capitalize">{channel.category}</dd>
              </div>
            </dl>
            <a
              className="btn btn-outline mt-4 min-h-9 w-full px-3 text-sm"
              href={`https://www.youtube.com/channel/${channel.channelId}`}
              target="_blank"
              rel="noreferrer"
            >
              <ArrowSquareOut size={16} weight="bold" />
              Open on YouTube
            </a>
          </section>
        </div>
      )}
    </div>
  )
}
