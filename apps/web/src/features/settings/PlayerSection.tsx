import type {
  CefrLevel,
  PlayerSeekSeconds,
  PlayerSpeed,
  PlayerTheme,
  PrefetchLookaheadMinutes,
  QueueLimit,
  SubtitleMode,
  SubtitleTap,
} from '@wortschatz/shared'
import {
  CEFR_LEVELS,
  DEFAULT_PLAYER_SUBTITLE_LAYOUT,
  GEMINI_MODELS,
  PREFETCH_LOOKAHEAD_OPTIONS,
  PLAYER_SEEK_OPTIONS,
  PLAYER_SPEEDS,
} from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { SelectField } from '../../components/ui/FormField'
import { Toggle } from '../../components/ui/Toggle'
import { clearSubtitleLayouts } from '../video/subtitleLayout'
import { PLAYER_THEME_OPTIONS } from '../video/playerThemes'
import {
  setAutoFetchBatchSize,
  setAutoFetchMeanings,
  setBubbleModel,
  setFormHints,
  setPlayerAutoplayNext,
  setPlayerQuality,
  setPlayerSeekSeconds,
  setPlayerSpeed,
  setPlayerTheme,
  setPlayerSubtitleLayout,
  setPlayerUseGlobalLayout,
  setShowRelatedVideos,
  setShowStarterSuggestions,
  setPrefetchLookaheadMinutes,
  setPrefetchMinLevel,
  setPrefetchPersian,
  setQueueLimit,
  setSubtitleBlur,
  setSubtitleFollow,
  setSubtitleLines,
  setSubtitleMode,
  setSubtitleOverlayLines,
  setSubtitleTap,
} from './settingsSlice'

const SUBTITLE_MODE_OPTIONS: { value: SubtitleMode; label: string }[] = [
  { value: 'overlay', label: 'On the video' },
  { value: 'lines', label: 'Lines below' },
]

const SUBTITLE_LINES_OPTIONS = [
  { value: '1', label: '1 line' },
  { value: '2', label: '2 lines' },
  { value: '3', label: '3 lines' },
  { value: '4', label: '4 lines' },
  { value: '5', label: '5 lines' },
]

const SUBTITLE_TAP_OPTIONS: { value: SubtitleTap; label: string }[] = [
  { value: 'persian', label: 'Persian + queue' },
  { value: 'persian_only', label: 'Persian only' },
  { value: 'queue', label: 'Queue only' },
]

const PREFETCH_LEVEL_OPTIONS: { value: CefrLevel; label: string }[] = CEFR_LEVELS.map((level) => ({
  value: level,
  label: level,
}))

const PREFETCH_MINUTES_OPTIONS = PREFETCH_LOOKAHEAD_OPTIONS.map((minutes) => ({
  value: String(minutes),
  label: minutes === 1 ? '1 minute ahead' : `${minutes} minutes ahead`,
}))

const QUEUE_LIMIT_OPTIONS = [
  { value: '20', label: '20 words' },
  { value: '50', label: '50 words' },
  { value: '100', label: '100 words' },
  { value: '200', label: '200 words' },
]

const AUTO_FETCH_OPTIONS = [
  { value: '3', label: 'Every 3 words' },
  { value: '5', label: 'Every 5 words' },
  { value: '10', label: 'Every 10 words' },
]

const SPEED_OPTIONS = PLAYER_SPEEDS.map((speed) => ({
  value: String(speed),
  label: `${speed}×`,
}))

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({
  value: model.id,
  label: model.label,
}))

const QUALITY_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'hd1080', label: '1080p' },
  { value: 'hd720', label: '720p' },
  { value: 'large', label: '480p' },
  { value: 'medium', label: '360p' },
  { value: 'small', label: '240p' },
]

/** Player defaults and subtitle behaviour shared by every video. */
export function PlayerSection() {
  const dispatch = useAppDispatch()
  const settings = useAppSelector((state) => state.settings)

  return (
    <div className="space-y-3">
      <section className="card" aria-labelledby="settings-player-defaults">
        <h2 id="settings-player-defaults" className="muted-label mb-3">
          Player defaults
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label="Player color theme"
            value={settings.playerTheme}
            options={PLAYER_THEME_OPTIONS}
            onChange={(value) => dispatch(setPlayerTheme(value as PlayerTheme))}
          />
          <SelectField
            label="Playback speed"
            value={String(settings.playerSpeed)}
            options={SPEED_OPTIONS}
            onChange={(value) => dispatch(setPlayerSpeed(Number(value) as PlayerSpeed))}
          />
          <SelectField
            label="Video quality"
            value={settings.playerQuality}
            options={QUALITY_OPTIONS}
            onChange={(value) => dispatch(setPlayerQuality(value))}
          />
          <SelectField
            label="Rewind / forward step"
            value={String(settings.playerSeekSeconds)}
            options={PLAYER_SEEK_OPTIONS.map((seconds) => ({
              value: String(seconds),
              label: `${seconds} seconds`,
            }))}
            onChange={(value) =>
              dispatch(setPlayerSeekSeconds(Number(value) as PlayerSeekSeconds))
            }
          />
        </div>
        <p className="mt-2 text-xs text-muted">
          Speed and quality changes inside the player last for this browser session; these are the
          values a new session starts with. The player color theme only changes the control deck and
          subtitle lines — the picture frame stays black.
        </p>
        <div className="mt-3 space-y-2">
          <Toggle
            label="Autoplay the next video in the queue"
            checked={settings.playerAutoplayNext}
            onChange={(checked) => dispatch(setPlayerAutoplayNext(checked))}
          />
          <Toggle
            label="Show related videos beside the player"
            checked={settings.showRelatedVideos}
            onChange={(checked) => dispatch(setShowRelatedVideos(checked))}
          />
          <Toggle
            label="Show suggested starter channels"
            checked={settings.showStarterSuggestions}
            onChange={(checked) => dispatch(setShowStarterSuggestions(checked))}
          />
        </div>
      </section>

      <section className="card" aria-labelledby="settings-player-subtitles">
        <h2 id="settings-player-subtitles" className="muted-label mb-3">
          Subtitles
        </h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-md">Placement</span>
          <SegmentedControl
            name="subtitle-mode"
            label="Subtitles"
            options={SUBTITLE_MODE_OPTIONS}
            value={settings.subtitleMode}
            onChange={(value) => dispatch(setSubtitleMode(value))}
          />
        </div>
        <div className="mt-3">
          <SelectField
            label="Subtitle lines"
            value={String(settings.subtitleLines)}
            options={SUBTITLE_LINES_OPTIONS}
            onChange={(value) => dispatch(setSubtitleLines(Number(value) as 1 | 2 | 3 | 4 | 5))}
          />
        </div>
        <div className="mt-3">
          <SelectField
            label="Lines kept on the video"
            value={String(settings.subtitleOverlayLines)}
            options={SUBTITLE_LINES_OPTIONS}
            onChange={(value) =>
              dispatch(setSubtitleOverlayLines(Number(value) as 1 | 2 | 3 | 4 | 5))
            }
          />
        </div>
        <div className="mt-3">
          <Toggle
            label="Follow current subtitle line"
            checked={settings.subtitleFollow}
            onChange={(checked) => dispatch(setSubtitleFollow(checked))}
          />
        </div>
        <div className="mt-3">
          <Toggle
            label="Blur the video behind subtitles"
            checked={settings.subtitleBlur}
            onChange={(checked) => dispatch(setSubtitleBlur(checked))}
          />
        </div>
        <div className="mt-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-md">Word tap</span>
            <SegmentedControl
              name="subtitle-tap"
              label="Word tap"
              options={SUBTITLE_TAP_OPTIONS}
              value={settings.subtitleTap}
              onChange={(value) => dispatch(setSubtitleTap(value))}
            />
          </div>
        </div>
      </section>

      <section className="card" aria-labelledby="settings-player-layout">
        <h2 id="settings-player-layout" className="muted-label mb-3">
          Subtitle position
        </h2>
        <Toggle
          label="Use one position for every video"
          checked={settings.playerUseGlobalLayout}
          onChange={(checked) => dispatch(setPlayerUseGlobalLayout(checked))}
        />
        <p className="mt-1 text-xs text-muted">
          {settings.playerUseGlobalLayout
            ? 'All videos use the position below. Dragging inside a video still updates it for that session.'
            : 'Each video remembers its own position. The position below is the starting point for new videos.'}
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {(
            [
              { key: 'x', label: 'Horizontal', min: 4, max: 96, unit: '%' },
              { key: 'y', label: 'Vertical', min: 4, max: 96, unit: '%' },
              { key: 'fontSize', label: 'Font size', min: 14, max: 32, unit: 'px' },
            ] as const
          ).map((control) => {
            const value = settings.playerSubtitleLayout[control.key]
            return (
              <label key={control.key} className="block">
                <span className="mb-1 flex items-center justify-between text-xs font-semibold">
                  <span>{control.label}</span>
                  <span className="text-muted">
                    {Math.round(value)}
                    {control.unit}
                  </span>
                </span>
                <input
                  type="range"
                  min={control.min}
                  max={control.max}
                  value={value}
                  aria-label={control.label}
                  onChange={(event) =>
                    dispatch(
                      setPlayerSubtitleLayout({
                        ...settings.playerSubtitleLayout,
                        [control.key]: Number(event.target.value),
                      }),
                    )
                  }
                  className="w-full accent-[var(--accent)]"
                />
              </label>
            )
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-outline min-h-9 px-3 text-sm"
            onClick={() => dispatch(setPlayerSubtitleLayout(DEFAULT_PLAYER_SUBTITLE_LAYOUT))}
          >
            Reset position
          </button>
          <button
            type="button"
            className="btn btn-outline min-h-9 px-3 text-sm"
            onClick={() => clearSubtitleLayouts()}
          >
            Clear per-video positions
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="settings-player-words">
        <h2 id="settings-player-words" className="muted-label mb-3">
          Word lookup
        </h2>
        <SelectField
          label="Bubble translation model"
          value={settings.bubbleModel}
          options={MODEL_OPTIONS}
          onChange={(value) => dispatch(setBubbleModel(value))}
        />
        <p className="mt-1 text-xs text-muted">
          The instant Persian word bubble and its background prefetch use this model. Lite keeps
          taps fast; a larger model can give more careful meanings.
        </p>
        <div className="mt-3">
          <Toggle
            label="Recognize base forms, phrases and verb particles"
            checked={settings.formHints}
            onChange={(checked) => dispatch(setFormHints(checked))}
          />
        </div>
        <p className="mt-1 text-xs text-muted">
          Adds the base form/lemma to instant meanings and queue entries. The model decides whether
          a verb is separable, takes a fixed preposition or belongs to a phrase (“fange … an” →
          “anfangen”). Off keeps the contextual meaning only.
        </p>
        <div className="mt-3">
          <Toggle
            label="Prefetch upcoming Persian"
            checked={settings.prefetchPersian}
            onChange={(checked) => dispatch(setPrefetchPersian(checked))}
          />
        </div>
        <p className="mt-1 text-xs text-muted">
          Warms upcoming subtitle words so instant taps open from cache. Playback prefetch only runs
          for the instant Persian tap modes above.
        </p>
        {settings.subtitleTap === 'queue' && settings.prefetchPersian && (
          <p className="mt-1 text-xs text-warning-strong">
            Queue only never asks for instant Persian, so playback prefetch is inactive until you
            pick one.
          </p>
        )}
        {settings.prefetchPersian && (
          <>
            <div className="mt-3">
              <SelectField
                label="Prefetch from level"
                value={settings.prefetchMinLevel}
                options={PREFETCH_LEVEL_OPTIONS}
                onChange={(value) => dispatch(setPrefetchMinLevel(value as CefrLevel))}
              />
            </div>
            <div className="mt-3">
              <SelectField
                label="Keep next minutes ready"
                value={String(settings.prefetchLookaheadMinutes)}
                options={PREFETCH_MINUTES_OPTIONS}
                onChange={(value) =>
                  dispatch(setPrefetchLookaheadMinutes(Number(value) as PrefetchLookaheadMinutes))
                }
              />
            </div>
          </>
        )}
        <div className="mt-3">
          <SelectField
            label="Queue limit"
            value={String(settings.queueLimit)}
            options={QUEUE_LIMIT_OPTIONS}
            onChange={(value) => dispatch(setQueueLimit(Number(value) as QueueLimit))}
          />
        </div>
        <div className="mt-3">
          <Toggle
            label="Auto-fetch full meanings"
            checked={settings.autoFetchMeanings}
            onChange={(checked) => dispatch(setAutoFetchMeanings(checked))}
          />
        </div>
        <p className="mt-1 text-xs text-muted">
          Fetches complete entries for queued words once a batch is ready. Turn this off to look
          meanings up manually.
        </p>
        {settings.autoFetchMeanings && (
          <div className="mt-3">
            <SelectField
              label="Auto-fetch batch size"
              value={String(settings.autoFetchBatchSize)}
              options={AUTO_FETCH_OPTIONS}
              onChange={(value) => dispatch(setAutoFetchBatchSize(Number(value) as 3 | 5 | 10))}
            />
          </div>
        )}
      </section>
    </div>
  )
}
