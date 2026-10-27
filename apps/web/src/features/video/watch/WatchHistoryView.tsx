import { useState } from 'react'
import { ClockCounterClockwise, Play, Trash, YoutubeLogo } from '@phosphor-icons/react'
import type { WatchHistoryItem, YoutubeVideoSummary } from '@wortschatz/shared'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import {
  useClearWatchHistoryMutation,
  useDeleteHistoryItemMutation,
  useGetYoutubeHistoryQuery,
} from '../../api/apiSlice'
import { SectionHeader, WatchEmpty, formatSeconds, relativeDate, watchProgress } from './cards'

interface WatchHistoryViewProps {
  onPlay: (video: YoutubeVideoSummary, resumeSeconds?: number) => void
  onOpenSearch: () => void
}

/** The full resume shelf, with per-row removal and a guarded clear-all. */
export function WatchHistoryView({ onPlay, onOpenSearch }: WatchHistoryViewProps) {
  const { data, isLoading, error } = useGetYoutubeHistoryQuery()
  const [deleteItem] = useDeleteHistoryItemMutation()
  const [clearHistory, clearState] = useClearWatchHistoryMutation()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const items = data?.items ?? []

  function play(item: WatchHistoryItem): void {
    onPlay(
      {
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
      },
      item.positionSeconds,
    )
  }

  return (
    <div className="mt-4 space-y-5">
      <SectionHeader
        title="Watch history"
        description={
          isLoading
            ? 'Loading your resume points…'
            : `${items.length} video${items.length === 1 ? '' : 's'} synced across your devices.`
        }
        action={
          items.length > 0 ? (
            <button
              type="button"
              className="btn btn-ghost min-h-9 px-2 text-sm"
              disabled={clearState.isLoading}
              onClick={() => setConfirmOpen(true)}
            >
              <Trash size={16} weight="bold" />
              Clear all
            </button>
          ) : undefined
        }
      />

      {error && (
        <div className="rounded-2xl border border-danger/30 bg-danger-soft/50 p-4 text-sm">
          <p className="font-semibold">Your watch history could not be loaded.</p>
          <p className="mt-0.5 text-muted">Check the connection and try again.</p>
        </div>
      )}

      {isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="flex animate-pulse gap-3 rounded-2xl border border-border bg-surface p-3"
            >
              <div className="aspect-video w-[150px] shrink-0 rounded-xl bg-surface-2" />
              <div className="flex-1 space-y-2 py-1">
                <div className="h-4 w-4/5 rounded bg-surface-2" />
                <div className="h-3 w-1/2 rounded bg-surface-2" />
                <div className="h-3 w-1/3 rounded bg-surface-2" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!isLoading && !error && items.length === 0 && (
        <WatchEmpty
          icon={<ClockCounterClockwise size={28} weight="duotone" />}
          title="Nothing watched yet"
        >
          Videos you play will show up here, ready to resume where you stopped.
          <div className="mt-4 flex justify-center">
            <button type="button" className="btn btn-primary" onClick={onOpenSearch}>
              <YoutubeLogo size={18} weight="fill" />
              Find something to watch
            </button>
          </div>
        </WatchEmpty>
      )}

      {!isLoading && items.length > 0 && (
        <ul className="space-y-2.5">
          {items.map((item) => {
            const progress = watchProgress(item)
            return (
              <li
                key={item.id}
                className="group flex items-center gap-3 rounded-2xl border border-border bg-surface p-2.5 shadow-sm transition-colors hover:border-accent/40 sm:gap-4 sm:p-3"
              >
                <button
                  type="button"
                  className="relative w-[118px] shrink-0 overflow-hidden rounded-xl bg-surface-2 text-left sm:w-[190px]"
                  onClick={() => play(item)}
                  aria-label={`Play ${item.title}`}
                >
                  <img
                    src={item.thumbnailUrl}
                    alt=""
                    loading="lazy"
                    className="aspect-video w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-opacity group-hover:bg-black/25 group-hover:opacity-100">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm">
                      <Play size={18} weight="fill" />
                    </span>
                  </span>
                  {item.durationText && (
                    <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {item.durationText}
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

                <button
                  type="button"
                  className="min-w-0 flex-1 self-start py-1 text-left"
                  onClick={() => play(item)}
                >
                  <span className="line-clamp-2 text-sm font-semibold leading-snug hover:text-accent-strong sm:text-[15px]">
                    {item.title}
                  </span>
                  <span className="mt-1 block truncate text-[13px] text-muted">
                    {item.channelTitle || 'YouTube'}
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-muted">
                    {relativeDate(item.watchedAt)}
                    {item.positionSeconds > 1 && (
                      <>
                        {' · '}
                        <span className="font-semibold text-accent-strong">
                          Resume at {formatSeconds(item.positionSeconds)}
                        </span>
                      </>
                    )}
                  </span>
                </button>

                <button
                  type="button"
                  className="icon-btn h-9 w-9 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                  aria-label={`Remove ${item.title} from history`}
                  onClick={() => void deleteItem(item.videoId)}
                >
                  <Trash size={16} weight="bold" />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Clear watch history?"
        description="This removes every resume point. Your saved videos and library groups stay untouched."
        confirmLabel="Clear history"
        busy={clearState.isLoading}
        onOpenChange={setConfirmOpen}
        onConfirm={() => {
          void clearHistory()
            .unwrap()
            .then(() => setConfirmOpen(false))
            .catch(() => setConfirmOpen(false))
        }}
      />
    </div>
  )
}
