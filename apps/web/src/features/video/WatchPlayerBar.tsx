import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import {
  ArrowsInSimple,
  ArrowsOutSimple,
  SlidersHorizontal,
  X,
} from '@phosphor-icons/react'
import { type SubtitleMode, type SubtitleTap } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { SelectField } from '../../components/ui/FormField'
import { Toggle } from '../../components/ui/Toggle'
import {
  setShowPersian,
  setSubtitleFollow,
  setSubtitleLines,
  setSubtitleMode,
  setSubtitleTap,
} from '../settings/settingsSlice'
import { clearQueue, clearVideoQueue, queueForVideo } from './queueSlice'

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]

const SUBTITLE_MODE_OPTIONS: { value: SubtitleMode; label: string }[] = [
  { value: 'overlay', label: 'On video' },
  { value: 'lines', label: 'Lines below' },
]

const SUBTITLE_TAP_OPTIONS: { value: SubtitleTap; label: string }[] = [
  { value: 'persian', label: 'Persian + queue' },
  { value: 'persian_only', label: 'Persian only' },
  { value: 'library_first', label: 'Library → AI' },
  { value: 'queue', label: 'Queue only' },
]

const LINES_OPTIONS = [1, 2, 3, 4, 5].map((value) => ({
  value: String(value),
  label: value === 1 ? '1 line' : `${value} lines`,
}))

const QUALITY_LABELS: Record<string, string> = {
  highres: '4K',
  hd2160: '2160p',
  hd1440: '1440p',
  hd1080: '1080p',
  hd720: '720p',
  large: '480p',
  medium: '360p',
  small: '240p',
  tiny: '144p',
}

function qualityLabel(value: string): string {
  return QUALITY_LABELS[value] ?? value
}

const ACTION_BUTTON =
  'inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.055] px-3 text-xs font-semibold text-white/75 transition-colors hover:border-white/20 hover:bg-white/[0.09] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a96e8]/40 disabled:pointer-events-none disabled:opacity-40'

const ACCENT_ACTION_BUTTON =
  'inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#8a96e8]/35 bg-[#8a96e8]/15 px-3 text-xs font-semibold text-[#dde2ff] transition-colors hover:border-[#8a96e8]/55 hover:bg-[#8a96e8]/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a96e8]/50'

interface WatchPlayerBarProps {
  /** Current video bucket for the queue controls. */
  videoKey: string | null
  active: boolean
  supported: boolean
  onToggleFullscreen: () => void
  playbackRate: number
  onPlaybackRateChange: (rate: number) => void
  quality: string
  qualities: string[]
  onQualityChange: (quality: string) => void
  /** Embedded YouTube can report quality levels; uploads cannot. */
  youtube: boolean
}

/**
 * Controls that belong next to the picture. Kept outside the iframe/stage so
 * they never cover YouTube's own play bar. In fullscreen the strip sits below
 * the stage, still outside the video pixels.
 */
export function WatchPlayerBar({
  videoKey,
  active,
  supported,
  onToggleFullscreen,
  playbackRate,
  onPlaybackRateChange,
  quality,
  qualities,
  onQualityChange,
  youtube,
}: WatchPlayerBarProps) {
  const dispatch = useAppDispatch()
  const settings = useAppSelector((state) => state.settings)
  const allQueue = useAppSelector((state) => state.videoQueue)
  const queue = useMemo(
    () => (videoKey ? queueForVideo(allQueue, videoKey) : allQueue),
    [allQueue, videoKey],
  )
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)

  useEffect(() => {
    if (!settingsOpen) {
      setConfirmClear(false)
      return
    }
    function onKey(event: KeyboardEvent): void {
      if (event.key === 'Escape') setSettingsOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [settingsOpen])

  const qualityOptions = useMemo(() => {
    const levels = [...new Set(qualities.filter(Boolean))]
    const options = [{ value: 'auto', label: 'Auto' }]
    for (const level of levels) {
      options.push({ value: level, label: qualityLabel(level) })
    }
    if (quality !== 'auto' && !levels.includes(quality)) {
      options.push({ value: quality, label: qualityLabel(quality) })
    }
    return options
  }, [qualities, quality])

  function clearCurrentQueue(): void {
    if (!confirmClear) {
      setConfirmClear(true)
      return
    }
    dispatch(videoKey ? clearVideoQueue(videoKey) : clearQueue())
    setConfirmClear(false)
  }

  const target = typeof document === 'undefined' ? null : document.fullscreenElement ?? document.body

  return (
    <>
      <div
        className={[
          'watch-player-bar relative overflow-hidden text-white after:pointer-events-none after:absolute after:inset-x-4 after:top-0 after:h-px after:bg-gradient-to-r after:from-transparent after:via-white/20 after:to-transparent',
          active
            ? 'shrink-0 border-t border-white/10 bg-[#0b0e14]/95 px-3 py-2.5 backdrop-blur-md'
            : 'mt-2 rounded-2xl border border-white/10 bg-[linear-gradient(180deg,#151922_0%,#0b0e14_100%)] px-3 py-3 shadow-[0_18px_38px_-24px_rgba(0,0,0,0.85)] sm:px-4',
        ].join(' ')}
      >
        <div className="relative flex items-center justify-end gap-2">
          <button
            type="button"
            className={ACTION_BUTTON}
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen(true)}
          >
            <SlidersHorizontal size={15} weight="bold" />
            Settings
          </button>
          <button
            type="button"
            className={ACCENT_ACTION_BUTTON}
            disabled={!supported}
            aria-label={active ? 'Exit fullscreen' : 'Fullscreen'}
            onClick={onToggleFullscreen}
          >
            {active ? (
              <ArrowsInSimple size={16} weight="bold" />
            ) : (
              <ArrowsOutSimple size={16} weight="bold" />
            )}
            {active ? 'Exit' : 'Fullscreen'}
          </button>
        </div>
      </div>

      {settingsOpen &&
        target &&
        createPortal(
          <div
            className="fixed inset-0 z-[200] flex items-end justify-center bg-black/60 p-2 backdrop-blur-sm sm:items-center"
            role="presentation"
            onClick={() => setSettingsOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Player settings"
              className="max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-border bg-surface p-5 text-text shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-strong">
                    <SlidersHorizontal size={18} weight="bold" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold">Player settings</h2>
                    <p className="text-xs text-muted">
                      Subtitles, taps and playback for this video.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn h-9 w-9 shrink-0"
                  aria-label="Close player settings"
                  onClick={() => setSettingsOpen(false)}
                >
                  <X size={17} weight="bold" />
                </button>
              </div>

              <div className="space-y-3">
                <SelectField
                  label="Subtitle type"
                  value={settings.subtitleMode}
                  options={SUBTITLE_MODE_OPTIONS}
                  onChange={(value) => dispatch(setSubtitleMode(value as SubtitleMode))}
                />
                <SelectField
                  label="Word tap action"
                  value={settings.subtitleTap}
                  options={SUBTITLE_TAP_OPTIONS}
                  onChange={(value) => dispatch(setSubtitleTap(value as SubtitleTap))}
                />
                <SelectField
                  label="Playback speed"
                  value={String(playbackRate)}
                  options={SPEED_OPTIONS.map((speed) => ({
                    value: String(speed),
                    label: `${speed}×`,
                  }))}
                  onChange={(value) => onPlaybackRateChange(Number(value))}
                />
                {youtube && (
                  <SelectField
                    label="Video quality"
                    value={quality}
                    options={qualityOptions}
                    onChange={onQualityChange}
                  />
                )}
              </div>

              <div className="mt-4 space-y-3 border-t border-border pt-4">
                <p className="muted-label">Subtitle display</p>
                <SelectField
                  label="Subtitle lines"
                  value={String(settings.subtitleLines)}
                  options={LINES_OPTIONS}
                  onChange={(value) =>
                    dispatch(setSubtitleLines(Number(value) as 1 | 2 | 3 | 4 | 5))
                  }
                />
                <Toggle
                  label="Follow the current line"
                  checked={settings.subtitleFollow}
                  onChange={(checked) => dispatch(setSubtitleFollow(checked))}
                />
                <Toggle
                  label="Show Persian text"
                  checked={settings.showPersian}
                  onChange={(checked) => dispatch(setShowPersian(checked))}
                />
              </div>

              <div className="mt-4 flex flex-col gap-2 border-t border-border pt-3">
                <button
                  type="button"
                  className="btn btn-outline w-full"
                  disabled={queue.length === 0}
                  onClick={clearCurrentQueue}
                >
                  {confirmClear
                    ? `Really clear ${queue.length} ${queue.length === 1 ? 'word' : 'words'}?`
                    : `Clear this video's queue (${queue.length})`}
                </button>
                <Link
                  className="btn btn-ghost w-full"
                  to="/settings"
                  onClick={() => setSettingsOpen(false)}
                >
                  All settings
                </Link>
              </div>
            </div>
          </div>,
          target,
        )}
    </>
  )
}
