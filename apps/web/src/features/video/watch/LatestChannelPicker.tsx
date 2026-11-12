import { useState } from 'react'
import { Check, CaretDown, Funnel } from '@phosphor-icons/react'
import type { FollowedChannel } from '@wortschatz/shared'

interface LatestChannelPickerProps {
  channels: FollowedChannel[]
  /** Empty means every followed channel is included. */
  selectedIds: string[]
  onChange: (ids: string[]) => void
}

function avatar(channel: FollowedChannel) {
  return (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-2">
      {channel.avatarUrl ? (
        <img src={channel.avatarUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <span className="text-[9px] font-bold text-muted">
          {channel.title.slice(0, 1).toUpperCase()}
        </span>
      )}
    </span>
  )
}

/**
 * The channel selector for the one-per-channel home feed. Every followed
 * channel is included until the reader narrows it down; deselecting the last
 * one is blocked so the feed always has a source.
 */
export function LatestChannelPicker({ channels, selectedIds, onChange }: LatestChannelPickerProps) {
  const [open, setOpen] = useState(false)
  const allSelected = selectedIds.length === 0
  const selected = new Set(selectedIds)
  const chosen = allSelected
    ? channels
    : channels.filter((channel) => selected.has(channel.channelId))

  function toggle(channelId: string): void {
    const next = new Set(allSelected ? channels.map((channel) => channel.channelId) : selectedIds)
    if (next.has(channelId)) {
      if (next.size <= 1) return
      next.delete(channelId)
    } else {
      next.add(channelId)
    }
    const ids = channels
      .filter((channel) => next.has(channel.channelId))
      .map((channel) => channel.channelId)
    // Choosing everything again is stored as the empty "all channels" value,
    // so channels followed later are picked up automatically.
    onChange(ids.length === channels.length ? [] : ids)
  }

  return (
    <div className="mb-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="latest-channel-picker"
        className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-muted transition hover:border-accent/40 hover:text-text"
        onClick={() => setOpen((value) => !value)}
      >
        <Funnel size={14} weight="bold" />
        {allSelected || chosen.length === channels.length
          ? `All ${channels.length} channel${channels.length === 1 ? '' : 's'}`
          : `${chosen.length} of ${channels.length} channels`}
        <CaretDown
          size={12}
          weight="bold"
          className={open ? 'rotate-180 transition-transform' : 'transition-transform'}
        />
      </button>

      {open && (
        <div
          id="latest-channel-picker"
          className="mt-2 rounded-2xl border border-border bg-surface-2/60 p-3"
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-muted">
              One newest video from each selected channel.
            </p>
            <button
              type="button"
              className="text-xs font-semibold text-accent-strong hover:underline disabled:text-muted disabled:no-underline"
              disabled={allSelected}
              onClick={() => onChange([])}
            >
              Select all
            </button>
          </div>
          {channels.length === 0 ? (
            <p className="text-xs text-muted">Follow channels to choose a feed.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {channels.map((channel) => {
                const included = allSelected || selected.has(channel.channelId)
                return (
                  <button
                    key={channel.channelId}
                    type="button"
                    aria-pressed={included}
                    aria-label={`${included ? 'Hide' : 'Show'} latest video from ${channel.title}`}
                    className={[
                      'inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition',
                      included
                        ? 'border-accent/40 bg-accent-soft text-accent-strong'
                        : 'border-border bg-surface text-muted hover:text-text',
                    ].join(' ')}
                    onClick={() => toggle(channel.channelId)}
                  >
                    {included ? <Check size={13} weight="bold" /> : avatar(channel)}
                    <span className="truncate">{channel.title}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
