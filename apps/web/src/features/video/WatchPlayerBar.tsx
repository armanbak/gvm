import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import {
  ArrowsInSimple,
  ArrowsOutSimple,
  GearSix,
  X,
} from '@phosphor-icons/react'
import {
  GEMINI_MODELS,
  type QueueLimit,
  type SubtitleMode,
  type SubtitleTap,
} from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { SelectField } from '../../components/ui/FormField'
import {
  setAutoFetchBatchSize,
  setDefaultModel,
  setQueueLimit,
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

const QUEUE_LIMIT_OPTIONS = [20, 50, 100, 200].map((value) => ({
  value: String(value),
  label: `${value} words`,
}))

const AUTO_FETCH_OPTIONS = [3, 5, 10].map((value) => ({
  value: String(value),
  label: `Every ${value} words`,
}))

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({
  value: model.id,
  label: model.label,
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
    const options = [{ value: 'auto', label: 'Auto (YouTube-managed)' }]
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

  const selectClass =
    'min-h-8 rounded-lg border border-white/20 bg-white/10 px-2 text-xs font-semibold text-white outline-none [color-scheme:dark] focus:border-white/60'
  const labelClass = 'inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-white/70'

  const target = typeof document === 'undefined' ? null : document.fullscreenElement ?? document.body

  return (
    <>
      <div
        className={[
          'watch-player-bar flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-white/10 bg-black/95 px-2 py-2 text-white',
          active ? 'shrink-0' : '',
        ].join(' ')}
      >
        <label className={labelClass}>
          <span>Subtitles</span>
          <select
            aria-label="Subtitle type"
            className={selectClass}
            value={settings.subtitleMode}
            onChange={(event) => dispatch(setSubtitleMode(event.target.value as SubtitleMode))}
          >
            {SUBTITLE_MODE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          <span>Tap</span>
          <select
            aria-label="Word tap action"
            className={selectClass}
            value={settings.subtitleTap}
            onChange={(event) => dispatch(setSubtitleTap(event.target.value as SubtitleTap))}
          >
            {SUBTITLE_TAP_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          <span>Speed</span>
          <select
            aria-label="Playback speed"
            className={selectClass}
            value={String(playbackRate)}
            onChange={(event) => onPlaybackRateChange(Number(event.target.value))}
          >
            {SPEED_OPTIONS.map((speed) => (
              <option key={speed} value={speed}>
                {speed}×
              </option>
            ))}
          </select>
        </label>
        {youtube && (
          <label className={labelClass}>
            <span>Quality</span>
            <select
              aria-label="Video quality"
              className={selectClass}
              value={quality}
              onChange={(event) => onQualityChange(event.target.value)}
            >
              {qualityOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="ml-auto inline-flex items-center gap-1.5">
          <button
            type="button"
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2 text-xs font-semibold text-white hover:bg-white/20"
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen(true)}
          >
            <GearSix size={15} weight="bold" />
            Settings
          </button>
          <button
            type="button"
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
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
        </span>
      </div>

      {settingsOpen &&
        target &&
        createPortal(
          <div
            className="fixed inset-0 z-[200] flex items-end justify-center bg-black/50 p-2 sm:items-center"
            role="presentation"
            onClick={() => setSettingsOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Player settings"
              className="max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-border bg-surface p-4 text-text shadow-card"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold">Player settings</h2>
                  <p className="text-xs text-muted">
                    Subtitle, queue and AI choices for this video.
                  </p>
                </div>
                <button
                  type="button"
                  className="icon-btn h-9 w-9"
                  aria-label="Close player settings"
                  onClick={() => setSettingsOpen(false)}
                >
                  <X size={17} weight="bold" />
                </button>
              </div>

              <div className="space-y-3">
                <SelectField
                  label="Subtitle lines"
                  value={String(settings.subtitleLines)}
                  options={LINES_OPTIONS}
                  onChange={(value) =>
                    dispatch(setSubtitleLines(Number(value) as 1 | 2 | 3 | 4 | 5))
                  }
                />
                <label className="flex items-center justify-between gap-3 text-sm font-semibold">
                  Follow the current line
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--accent)]"
                    checked={settings.subtitleFollow}
                    onChange={(event) => dispatch(setSubtitleFollow(event.target.checked))}
                  />
                </label>
                <label className="flex items-center justify-between gap-3 text-sm font-semibold">
                  Show Persian text
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--accent)]"
                    checked={settings.showPersian}
                    onChange={(event) => dispatch(setShowPersian(event.target.checked))}
                  />
                </label>
                <SelectField
                  label="Queue limit"
                  value={String(settings.queueLimit)}
                  options={QUEUE_LIMIT_OPTIONS}
                  onChange={(value) =>
                    dispatch(setQueueLimit(Number(value) as QueueLimit))
                  }
                />
                <SelectField
                  label="Auto-fetch full meanings"
                  value={String(settings.autoFetchBatchSize)}
                  options={AUTO_FETCH_OPTIONS}
                  onChange={(value) =>
                    dispatch(setAutoFetchBatchSize(Number(value) as 3 | 5 | 10))
                  }
                />
                <SelectField
                  label="AI model"
                  value={settings.defaultModel}
                  options={MODEL_OPTIONS}
                  onChange={(value) => dispatch(setDefaultModel(value))}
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
