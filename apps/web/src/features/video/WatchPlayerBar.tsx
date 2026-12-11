import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowsInSimple,
  ArrowsOutCardinal,
  ArrowsOutSimple,
  EyeSlash,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkle,
  Trash,
  X,
} from '@phosphor-icons/react'
import {
  GEMINI_MODELS,
  modelLabel,
  type PlayerTheme,
  type SubtitleMode,
  type SubtitleTap,
} from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { SelectField } from '../../components/ui/FormField'
import { Toggle } from '../../components/ui/Toggle'
import { topLayerTarget } from '../../lib/topLayer'
import {
  setBubbleModel,
  setPlayerTheme,
  setShowPersian,
  setSubtitleBlur,
  setSubtitleFollow,
  setSubtitleLines,
  setSubtitleMode,
  setSubtitleOverlayLines,
  setSubtitleTap,
} from '../settings/settingsSlice'
import { clearQueue, clearVideoQueue, queueForVideo } from './queueSlice'
import {
  clearPersianCache,
  listPersianCache,
  removePersianCache,
  type PersianCacheEntry,
} from './persianCache'
import type { PersianResult } from './persian'
import {
  SUBTITLE_SHIFT_MAX,
  SUBTITLE_SHIFT_MIN,
  clampSubtitleShift,
  formatSubtitleShift,
} from './subtitleOffset'
import {
  DEFAULT_SUBTITLE_LAYOUT,
  SUBTITLE_FONT_SIZE_MAX,
  SUBTITLE_FONT_SIZE_MIN,
  type SubtitleLayout,
} from './subtitleLayout'
import { formatSeconds } from './watch/cards'
import { PLAYER_THEME_OPTIONS } from './playerThemes'

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]

const SUBTITLE_MODE_OPTIONS: { value: SubtitleMode; label: string }[] = [
  { value: 'overlay', label: 'On video' },
  { value: 'lines', label: 'Lines below' },
]

const SUBTITLE_TAP_OPTIONS: { value: SubtitleTap; label: string }[] = [
  { value: 'persian', label: 'Persian + queue' },
  { value: 'persian_only', label: 'Persian only' },
  { value: 'queue', label: 'Queue only' },
]

const LINES_OPTIONS = [1, 2, 3, 4, 5].map((value) => ({
  value: String(value),
  label: value === 1 ? '1 line' : `${value} lines`,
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

const ACTION_BUTTON =
  'inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 rounded-full border border-border bg-surface-2 text-xs font-semibold text-muted transition-colors hover:border-border-strong hover:bg-surface-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:pointer-events-none disabled:opacity-40 sm:w-auto sm:px-3'

const ACTIVE_ACTION_BUTTON =
  'inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 rounded-full border border-accent/45 bg-accent-soft text-xs font-semibold text-accent-strong transition-colors hover:border-accent/70 hover:bg-accent/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:w-auto sm:px-3'

const ACCENT_ACTION_BUTTON =
  'inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-accent text-xs font-bold text-on-accent shadow-[0_10px_24px_-12px_var(--accent-glow)] transition-colors hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:pointer-events-none disabled:opacity-40 sm:w-auto sm:px-3'

const FLOATING_BUTTON =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-full px-3 text-[11px] font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30'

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
  /** Overlay placement and text size for this video, saved per video key. */
  subtitleLayout: SubtitleLayout
  onSubtitleLayoutChange: (layout: SubtitleLayout, commit?: boolean) => void
  /** Temporary subtitle edit mode; reveals the grip on touch screens. */
  subtitleMoveMode: boolean
  onSubtitleMoveModeChange: (active: boolean) => void
  /**
   * Subtitle/audio sync offset in seconds for this video (positive shows
   * subtitles later). Undefined hides the sync section (no cues to shift).
   */
  subtitleShift?: number
  onSubtitleShiftChange?: (seconds: number) => void
  /** App-owned transport controls, shared by YouTube and local files alike. */
  playing?: boolean
  duration?: number
  time?: number
  onSeek?: (seconds: number) => void
  onTogglePlayback?: () => void
  /** Session volume 0..1 behind the ↑/↓/M keyboard shortcuts. */
  volume?: number
  muted?: boolean
  onVolumeChange?: (volume: number, muted: boolean) => void
  /** Seconds the rewind / forward buttons jump. */
  seekSeconds?: number
  /** Re-asks the model for one cached sense, replacing the stored answer. */
  onRegenerateMeaning?: (selection: string, sentence: string) => Promise<PersianResult | null>
  /** Embedded YouTube can report quality levels; uploads cannot. */
  youtube: boolean
}

/**
 * Controls that belong next to the picture. Both players hide their native
 * strips (YouTube's via the embed parameters, a local file's by not setting
 * `controls`), so this bar carries the play/seek transport for either. In
 * fullscreen the strip sits below the stage and can be dismissed, leaving
 * compact floating controls so settings and exit stay reachable.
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
  subtitleLayout,
  onSubtitleLayoutChange,
  subtitleMoveMode,
  onSubtitleMoveModeChange,
  subtitleShift,
  onSubtitleShiftChange,
  playing = false,
  duration = 0,
  time = 0,
  onSeek,
  onTogglePlayback,
  volume,
  muted,
  onVolumeChange,
  seekSeconds = 10,
  onRegenerateMeaning,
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
  // Latest transport values for the keyboard listener, which registers once
  // and reads through refs instead of re-subscribing on every time update.
  const transportRef = useRef({ time: 0, duration: 0 })
  const keyboardRef = useRef<{
    onSeek?: (seconds: number) => void
    onTogglePlayback?: () => void
    onToggleFullscreen: () => void
    onVolumeChange?: (volume: number, muted: boolean) => void
    seekSeconds: number
    volume: number
    muted: boolean
    settingsOpen: boolean
    active: boolean
  }>({
    onToggleFullscreen: () => {},
    seekSeconds: 10,
    volume: 1,
    muted: false,
    settingsOpen: false,
    active: false,
  })
  const [confirmClear, setConfirmClear] = useState(false)
  /** The fullscreen bar can be dismissed for an uninterrupted picture. */
  const [barHidden, setBarHidden] = useState(false)
  const [cached, setCached] = useState<PersianCacheEntry[]>([])
  const [showCached, setShowCached] = useState(false)
  const [regenerating, setRegenerating] = useState<string | null>(null)
  const [cacheNotice, setCacheNotice] = useState<string | null>(null)

  function refreshCached(): void {
    setCached(listPersianCache(videoKey))
  }

  useEffect(() => {
    if (settingsOpen) setCached(listPersianCache(videoKey))
  }, [settingsOpen, videoKey])

  function forgetMeaning(entry: PersianCacheEntry): void {
    removePersianCache(videoKey, entry.selection, entry.sentence)
    setCacheNotice(`Removed “${entry.selection}”.`)
    refreshCached()
  }

  function forgetEveryMeaning(): void {
    clearPersianCache(videoKey)
    setCacheNotice('Every saved meaning for this video was removed.')
    refreshCached()
  }

  async function regenerateMeaning(entry: PersianCacheEntry): Promise<void> {
    if (!onRegenerateMeaning || regenerating) return
    const key = `${entry.selection}|||${entry.sentence}`
    setRegenerating(key)
    setCacheNotice(null)
    try {
      const result = await onRegenerateMeaning(entry.selection, entry.sentence)
      setCacheNotice(
        result?.persian
          ? `New meaning for “${entry.selection}”.`
          : `No new meaning came back for “${entry.selection}”.`,
      )
    } finally {
      setRegenerating(null)
      refreshCached()
    }
  }

  // Leaving fullscreen always restores the bar; it is only optional there.
  useEffect(() => {
    if (!active) setBarHidden(false)
  }, [active])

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

  // Laptop keyboard transport for both players: Space/K play-pause, ←/→ or
  // J/L seek by the configured step, ↑/↓ volume, M mute, F fullscreen, and
  // 0-9 jump to that tenth of the video. Typing in fields, open dialogs
  // (except the fullscreen frame itself, which is a <dialog>), and the
  // settings sheet are left alone.
  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      const cfg = keyboardRef.current
      if (!cfg.onSeek || !cfg.onTogglePlayback) return
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (cfg.settingsOpen) return
      const target = event.target instanceof HTMLElement ? event.target : null
      if (target) {
        const dialog = target.closest('[role="dialog"]')
        if (dialog && !dialog.classList.contains('video-frame')) return
        const isRange = target instanceof HTMLInputElement && target.type === 'range'
        const textField =
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          (target instanceof HTMLInputElement &&
            !['range', 'checkbox', 'radio', 'button', 'submit', 'file'].includes(target.type))
        if (textField) return
        // The focused seek slider already handles arrows natively.
        if (isRange && event.key.startsWith('Arrow')) return
      }
      const clampVolume = (value: number): number =>
        Math.min(1, Math.max(0, Math.round(value * 10) / 10))
      const seekBy = (delta: number): void => {
        const { time, duration } = transportRef.current
        const next =
          duration > 0
            ? Math.min(duration, Math.max(0, time + delta))
            : Math.max(0, time + delta)
        cfg.onSeek?.(next)
      }
      switch (event.key) {
        case ' ':
          event.preventDefault()
          cfg.onTogglePlayback()
          break
        case 'k':
        case 'K':
          cfg.onTogglePlayback()
          break
        case 'ArrowLeft':
        case 'j':
        case 'J':
          event.preventDefault()
          seekBy(-cfg.seekSeconds)
          break
        case 'ArrowRight':
        case 'l':
        case 'L':
          event.preventDefault()
          seekBy(cfg.seekSeconds)
          break
        case 'ArrowUp':
          if (cfg.onVolumeChange) {
            event.preventDefault()
            cfg.onVolumeChange(clampVolume(cfg.volume + 0.1), false)
          }
          break
        case 'ArrowDown':
          if (cfg.onVolumeChange) {
            event.preventDefault()
            cfg.onVolumeChange(clampVolume(cfg.volume - 0.1), cfg.muted)
          }
          break
        case 'm':
        case 'M':
          cfg.onVolumeChange?.(cfg.volume, !cfg.muted)
          break
        case 'f':
        case 'F':
          cfg.onToggleFullscreen()
          break
        case 'Escape':
          // Native fullscreen normally reserves Esc for itself; exiting via
          // the same toggle covers engines that deliver the key to the page
          // (and the pseudo-fullscreen fallback, whose own Esc handler
          // agrees). The settings sheet above has already returned early.
          if (cfg.active) cfg.onToggleFullscreen()
          break
        default:
          if (/^[0-9]$/.test(event.key) && transportRef.current.duration > 0) {
            cfg.onSeek(transportRef.current.duration * (Number(event.key) / 10))
          }
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  keyboardRef.current = {
    onSeek,
    onTogglePlayback,
    onToggleFullscreen,
    onVolumeChange,
    seekSeconds,
    volume: volume ?? 1,
    muted: muted ?? false,
    settingsOpen,
    active,
  }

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

  // The settings sheet must live in the same top layer as the player: portaling
  // it to the body leaves it inert behind a modal pseudo-fullscreen dialog and
  // behind the native fullscreen element.
  const target = topLayerTarget()
  // Both players (YouTube embed and local file) drive this same strip; only
  // the quality picker below stays YouTube-only.
  const showPlayback = onSeek !== undefined && onTogglePlayback !== undefined
  const showMove = settings.subtitleMode === 'overlay' || active
  const durationSeconds = duration > 0 ? duration : 0
  const shownTime = Math.min(Math.max(time, 0), durationSeconds)
  transportRef.current = { time: shownTime, duration: durationSeconds }
  const progress = durationSeconds > 0 ? (shownTime / durationSeconds) * 100 : 0

  return (
    <>
      {barHidden && active ? (
        <div
          className="fixed right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[130] flex items-center gap-1 rounded-full border border-border bg-surface/90 p-1 text-text shadow-xl backdrop-blur-md"
          role="group"
          aria-label="Fullscreen controls"
        >
          <button
            type="button"
            className={FLOATING_BUTTON}
            aria-label="Show player bar"
            onClick={() => setBarHidden(false)}
          >
            <SlidersHorizontal size={14} weight="bold" />
            Controls
          </button>
          <button
            type="button"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-accent text-on-accent transition-colors hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            aria-label="Exit fullscreen"
            onClick={onToggleFullscreen}
          >
            <ArrowsInSimple size={15} weight="bold" />
          </button>
        </div>
      ) : (
        <div
          className={[
            'watch-player-bar relative overflow-hidden border-t border-border text-text',
            active
              ? 'shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 sm:px-4'
              : 'px-3 py-3 sm:px-4 sm:py-3.5',
          ].join(' ')}
        >
          {showPlayback && (
            <div className="relative flex flex-wrap items-center gap-2 sm:flex-nowrap sm:gap-2.5">
              <button
                type="button"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent shadow-[0_10px_26px_-12px_var(--accent-glow)] transition-[transform,background-color] hover:bg-accent-strong active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                aria-label={playing ? 'Pause video' : 'Play video'}
                onClick={() => onTogglePlayback?.()}
              >
                {playing ? <Pause size={17} weight="fill" /> : <Play size={17} weight="fill" />}
              </button>
              <button
                type="button"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:pointer-events-none disabled:opacity-35"
                aria-label={`Rewind ${seekSeconds} seconds`}
                title={`Rewind ${seekSeconds}s`}
                disabled={shownTime <= 0}
                onClick={() => onSeek?.(Math.max(0, shownTime - seekSeconds))}
              >
                <ArrowCounterClockwise size={18} weight="bold" />
              </button>
              <button
                type="button"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:pointer-events-none disabled:opacity-35"
                aria-label={`Forward ${seekSeconds} seconds`}
                title={`Forward ${seekSeconds}s`}
                disabled={durationSeconds > 0 && shownTime >= durationSeconds}
                onClick={() =>
                  onSeek?.(
                    durationSeconds > 0
                      ? Math.min(durationSeconds, shownTime + seekSeconds)
                      : shownTime + seekSeconds,
                  )
                }
              >
                <ArrowClockwise size={18} weight="bold" />
              </button>
              {/* On portrait phones the seek rail gets its own full-width row
                  instead of squeezing the time labels into the buttons. */}
              <div className="order-last flex w-full min-w-0 items-center gap-2 sm:order-none sm:w-auto sm:flex-1">
                <span className="w-9 shrink-0 text-right text-[11px] font-semibold leading-none tabular-nums text-text/80">
                  {formatSeconds(shownTime)}
                </span>
                <input
                  type="range"
                  aria-label="Seek video"
                  min={0}
                  max={durationSeconds}
                  step={0.1}
                  value={shownTime}
                  aria-valuetext={`${formatSeconds(shownTime)} of ${formatSeconds(durationSeconds)}`}
                  disabled={durationSeconds <= 0}
                  onChange={(event) => onSeek?.(Number(event.target.value))}
                  className="player-seek min-w-0 flex-1"
                  style={{ '--seek-progress': `${progress}%` } as CSSProperties}
                />
                <span className="w-9 shrink-0 text-[11px] font-medium leading-none tabular-nums text-muted">
                  {durationSeconds > 0 ? formatSeconds(durationSeconds) : '--:--'}
                </span>
              </div>
            </div>
          )}

          <div
            className={[
              'relative flex flex-wrap items-center gap-1.5 sm:gap-2',
              showPlayback ? 'mt-2' : '',
            ].join(' ')}
          >
            {showMove && (
              <button
                type="button"
                className={subtitleMoveMode ? ACTIVE_ACTION_BUTTON : ACTION_BUTTON}
                aria-label="Move subtitles"
                aria-pressed={subtitleMoveMode}
                title="Move subtitles"
                onClick={() => onSubtitleMoveModeChange(!subtitleMoveMode)}
              >
                <ArrowsOutCardinal size={16} weight="bold" />
                <span className="hidden sm:inline">Move</span>
              </button>
            )}
            {/* Keep the control cluster together so it wraps below Move on a
                narrow phone rather than overlapping it. */}
            <div className="ml-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                className={ACTION_BUTTON}
                aria-label="Settings"
                aria-expanded={settingsOpen}
                onClick={() => setSettingsOpen(true)}
              >
                <SlidersHorizontal size={16} weight="bold" />
                <span className="hidden sm:inline">Settings</span>
              </button>
              {active && (
                <button
                  type="button"
                  className={ACTION_BUTTON}
                  aria-label="Hide player bar"
                  onClick={() => {
                    setSettingsOpen(false)
                    setBarHidden(true)
                  }}
                >
                  <EyeSlash size={16} weight="bold" />
                  <span className="hidden sm:inline">Hide bar</span>
                </button>
              )}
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
                <span className="hidden sm:inline">{active ? 'Exit' : 'Fullscreen'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {settingsOpen &&
        target &&
        createPortal(
          <div
            className="fixed inset-0 z-[200] flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4"
            role="presentation"
            onClick={() => setSettingsOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Player settings"
              className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-t-[1.75rem] border-t border-border bg-surface px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 text-text shadow-2xl sm:rounded-3xl sm:border sm:p-5"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border sm:hidden" />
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
                  label="Bubble translation model"
                  value={settings.bubbleModel}
                  options={MODEL_OPTIONS}
                  onChange={(value) => dispatch(setBubbleModel(value))}
                />
                <SelectField
                  label="Player color theme"
                  value={settings.playerTheme}
                  options={PLAYER_THEME_OPTIONS}
                  onChange={(value) => dispatch(setPlayerTheme(value as PlayerTheme))}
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
                {settings.subtitleMode === 'overlay' && (
                  <div>
                    <SelectField
                      label="Lines on video"
                      value={String(settings.subtitleOverlayLines)}
                      options={LINES_OPTIONS}
                      onChange={(value) =>
                        dispatch(setSubtitleOverlayLines(Number(value) as 1 | 2 | 3 | 4 | 5))
                      }
                    />
                    <p className="mt-1 text-xs text-muted">
                      Earlier lines stay visible so there is more time to tap a word.
                    </p>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <label htmlFor="player-subtitle-size" className="muted-label">
                        Subtitle size
                      </label>
                      <span className="text-xs font-semibold tabular-nums text-muted">
                        {subtitleLayout.fontSize}px
                      </span>
                    </div>
                    <input
                      id="player-subtitle-size"
                      type="range"
                      min={SUBTITLE_FONT_SIZE_MIN}
                      max={SUBTITLE_FONT_SIZE_MAX}
                      step={1}
                      value={subtitleLayout.fontSize}
                      onChange={(event) =>
                        onSubtitleLayoutChange(
                          { ...subtitleLayout, fontSize: Number(event.target.value) },
                          true,
                        )
                      }
                      className="mt-2 h-2 w-full cursor-pointer accent-[var(--accent)]"
                    />
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="max-w-[16rem] text-xs text-muted">
                        Use Move in the player bar to reposition it.{' '}
                        {settings.playerUseGlobalLayout
                          ? 'This position applies to every video.'
                          : 'Remembered for this video.'}
                      </p>
                      <button
                        type="button"
                        className="btn btn-outline min-h-8 shrink-0 px-2.5 text-xs"
                        onClick={() =>
                          onSubtitleLayoutChange(
                            {
                              ...subtitleLayout,
                              x: DEFAULT_SUBTITLE_LAYOUT.x,
                              y: DEFAULT_SUBTITLE_LAYOUT.y,
                            },
                            true,
                          )
                        }
                      >
                        Reset
                      </button>
                    </div>
                    <div className="mt-3">
                      <Toggle
                        label="Blur the video behind subtitles"
                        checked={settings.subtitleBlur}
                        onChange={(checked) => dispatch(setSubtitleBlur(checked))}
                      />
                    </div>
                  </div>
                )}
                {settings.subtitleMode === 'lines' && (
                  <SelectField
                    label="Subtitle lines"
                    value={String(settings.subtitleLines)}
                    options={LINES_OPTIONS}
                    onChange={(value) =>
                      dispatch(setSubtitleLines(Number(value) as 1 | 2 | 3 | 4 | 5))
                    }
                  />
                )}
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

              {onSubtitleShiftChange && subtitleShift !== undefined && (
                <div className="mt-4 border-t border-border pt-4">
                  <p className="muted-label">Subtitle sync</p>
                  <p className="mt-1 text-xs text-muted">
                    If the words appear before you hear them, shift the subtitles later — and the
                    other way round when they trail behind the audio. Remembered for this video.
                  </p>
                  <div
                    className="mt-2 flex flex-wrap items-center gap-1.5"
                    role="group"
                    aria-label="Shift subtitles"
                  >
                    <button
                      type="button"
                      className="btn btn-outline min-h-8 shrink-0 px-2.5 text-xs"
                      aria-label="Shift subtitles 1 second earlier"
                      disabled={subtitleShift <= SUBTITLE_SHIFT_MIN}
                      onClick={() =>
                        onSubtitleShiftChange(clampSubtitleShift(subtitleShift - 1))
                      }
                    >
                      −1s
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline min-h-8 shrink-0 px-2.5 text-xs"
                      aria-label="Shift subtitles 0.1 seconds earlier"
                      disabled={subtitleShift <= SUBTITLE_SHIFT_MIN}
                      onClick={() =>
                        onSubtitleShiftChange(clampSubtitleShift(subtitleShift - 0.1))
                      }
                    >
                      −0.1s
                    </button>
                    <span className="min-w-28 text-center text-sm font-semibold tabular-nums">
                      <span>{formatSubtitleShift(subtitleShift)}</span>{' '}
                      <span className="text-xs font-medium text-muted">
                        {subtitleShift === 0
                          ? '· in sync'
                          : subtitleShift > 0
                            ? '· subtitles later'
                            : '· subtitles earlier'}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="btn btn-outline min-h-8 shrink-0 px-2.5 text-xs"
                      aria-label="Shift subtitles 0.1 seconds later"
                      disabled={subtitleShift >= SUBTITLE_SHIFT_MAX}
                      onClick={() =>
                        onSubtitleShiftChange(clampSubtitleShift(subtitleShift + 0.1))
                      }
                    >
                      +0.1s
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline min-h-8 shrink-0 px-2.5 text-xs"
                      aria-label="Shift subtitles 1 second later"
                      disabled={subtitleShift >= SUBTITLE_SHIFT_MAX}
                      onClick={() =>
                        onSubtitleShiftChange(clampSubtitleShift(subtitleShift + 1))
                      }
                    >
                      +1s
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline min-h-8 shrink-0 px-2.5 text-xs"
                      aria-label="Reset subtitle sync"
                      disabled={subtitleShift === 0}
                      onClick={() => onSubtitleShiftChange(0)}
                    >
                      Reset
                    </button>
                  </div>
                  <input
                    type="range"
                    aria-label="Subtitle shift in seconds"
                    min={SUBTITLE_SHIFT_MIN}
                    max={SUBTITLE_SHIFT_MAX}
                    step={0.1}
                    value={subtitleShift}
                    onChange={(event) =>
                      onSubtitleShiftChange(clampSubtitleShift(Number(event.target.value)))
                    }
                    className="mt-2 h-2 w-full cursor-pointer accent-[var(--accent)]"
                  />
                </div>
              )}

              <div className="mt-4 border-t border-border pt-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="muted-label">Saved meanings ({cached.length})</p>
                  {cached.length > 0 && (
                    <button
                      type="button"
                      className="text-xs font-semibold text-muted underline-offset-2 hover:text-danger hover:underline"
                      onClick={forgetEveryMeaning}
                    >
                      Clear all
                    </button>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted">
                  Generated answers stay on this device for this video. Remove one to ask again.
                </p>
                {cached.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">No meanings saved for this video yet.</p>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn btn-ghost mt-2 min-h-8 w-full justify-between px-2 text-xs"
                      aria-expanded={showCached}
                      onClick={() => setShowCached((open) => !open)}
                    >
                      <span>{showCached ? 'Hide saved meanings' : 'Show saved meanings'}</span>
                      <span className="text-muted">{cached.length}</span>
                    </button>
                    {showCached && (
                      <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto pr-1">
                        {cached.map((entry) => {
                          const key = `${entry.selection}|||${entry.sentence}`
                          const busy = regenerating === key
                          return (
                            <li
                              key={key}
                              className="rounded-control border border-border bg-surface-2 px-2 py-1.5"
                              title={entry.sentence}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold">
                                    {entry.selection}
                                  </p>
                                  <p className="truncate text-xs text-muted" dir="auto">
                                    {entry.result.persian}
                                  </p>
                                  <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-muted">
                                    {modelLabel(entry.model)}
                                  </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-0.5">
                                  {onRegenerateMeaning && (
                                    <button
                                      type="button"
                                      className="icon-btn h-7 w-7"
                                      aria-label={`Regenerate the meaning for ${entry.selection}`}
                                      title="Regenerate"
                                      disabled={regenerating !== null}
                                      onClick={() => void regenerateMeaning(entry)}
                                    >
                                      {busy ? (
                                        <Sparkle size={14} className="animate-pulse" />
                                      ) : (
                                        <Sparkle size={14} />
                                      )}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="icon-btn h-7 w-7 text-muted hover:text-danger"
                                    aria-label={`Remove the saved meaning for ${entry.selection}`}
                                    title="Remove"
                                    onClick={() => forgetMeaning(entry)}
                                  >
                                    <Trash size={14} />
                                  </button>
                                </div>
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </>
                )}
                {cacheNotice && (
                  <p role="status" className="mt-2 text-xs text-muted">
                    {cacheNotice}
                  </p>
                )}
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
