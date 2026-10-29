import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, FileArrowUp, FileCsv } from '@phosphor-icons/react'
import type {
  CefrLevel,
  ExampleLength,
  HighlightColor,
  LemmaForm,
  PrefetchLookaheadMinutes,
  PromptVersion,
  QueueLimit,
  SubtitleMode,
  SubtitleTap,
  ThemeChoice,
  ThinkingLevel,
  WordsPerPage,
} from '@wortschatz/shared'
import { CEFR_LEVELS, GEMINI_MODELS, PREFETCH_LOOKAHEAD_OPTIONS } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { PageHeader } from '../../components/ui/PageHeader'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { SelectField } from '../../components/ui/FormField'
import { Toggle } from '../../components/ui/Toggle'
import { ExportDialog } from '../export/ExportDialog'
import type { ExportFormat } from '../export/exportDownload'
import { AccountSection } from './AccountSection'
import {
  setAiBatchSize,
  setAskForProofread,
  setAutoFetchBatchSize,
  setDefaultModel,
  setExampleLength,
  setExamplesPerMeaning,
  setExplanationSentences,
  setFabLocked,
  setFlexibleFields,
  setHighlightColor,
  setLemmaForm,
  setPrefetchLookaheadMinutes,
  setPrefetchMinLevel,
  setPrefetchPersian,
  setPromptVersion,
  setQueueLimit,
  setShowPersian,
  setShowQuickPersian,
  setShowQuickSignOut,
  setShowQuickTheme,
  setSubtitleFollow,
  setSubtitleLines,
  setSubtitleMode,
  setSubtitleTap,
  setTemperature,
  setTheme,
  setThinkingLevel,
  setWordsPerPage,
} from './settingsSlice'

const THEME_OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
]

const HIGHLIGHT_COLOR_OPTIONS: { value: HighlightColor; label: string; swatch: string }[] = [
  { value: 'yellow', label: 'Yellow', swatch: '#d9a441' },
  { value: 'green', label: 'Green', swatch: '#4fae86' },
  { value: 'blue', label: 'Blue', swatch: '#4c7bd9' },
  { value: 'pink', label: 'Pink', swatch: '#d4607a' },
  { value: 'purple', label: 'Purple', swatch: '#8e6bae' },
  { value: 'teal', label: 'Teal', swatch: '#3f9e9e' },
]

const LEMMA_FORM_OPTIONS: { value: LemmaForm; label: string }[] = [
  { value: 'input', label: 'As typed' },
  { value: 'infinitive', label: 'Verbs as infinitive' },
  { value: 'base', label: 'Everything as base form' },
]

const BATCH_SIZE_OPTIONS = [
  { value: '3', label: '3 words (safest)' },
  { value: '5', label: '5 words' },
]

const EXAMPLE_COUNT_OPTIONS = [
  { value: '2', label: '2 examples' },
  { value: '3', label: '3 examples' },
  { value: '4', label: '4 examples' },
]

const EXAMPLE_LENGTH_OPTIONS = [
  { value: 'short', label: 'Short (8–12 words)' },
  { value: 'medium', label: 'Medium (10–20 words)' },
  { value: 'long', label: 'Long (15–30 words)' },
]

const EXPLANATION_OPTIONS = [
  { value: '1', label: '1 sentence' },
  { value: '2', label: '2 sentences' },
  { value: '3', label: '3 sentences' },
]

const TEMPERATURE_OPTIONS = [
  { value: '0', label: '0 (exact)' },
  { value: '0.1', label: '0.1' },
  { value: '0.2', label: '0.2 (precise)' },
  { value: '0.3', label: '0.3' },
  { value: '0.5', label: '0.5 (balanced)' },
  { value: '0.7', label: '0.7' },
  { value: '1', label: '1 (creative)' },
]

const THINKING_OPTIONS: { value: ThinkingLevel; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
]

const PROMPT_OPTIONS: { value: PromptVersion; label: string }[] = [
  { value: 'detailed', label: 'Detailed' },
  { value: 'classic', label: 'Classic' },
]

const WORDS_PER_PAGE_OPTIONS = [
  { value: '10', label: '10 words' },
  { value: '25', label: '25 words' },
  { value: '50', label: '50 words' },
  { value: '100', label: '100 words' },
  { value: 'all', label: 'All words' },
]

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({
  value: model.id,
  label: model.label,
}))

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
  { value: 'library_first', label: 'Library → AI' },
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

/** User preferences: appearance, Persian visibility, AI defaults and account. */
export default function SettingsPage() {
  const dispatch = useAppDispatch()
  const settings = useAppSelector((state) => state.settings)
  const [exportFormat, setExportFormat] = useState<ExportFormat | null>(null)

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Settings" description="Appearance, AI and your data." />

      <div className="space-y-3">
        <section className="card" aria-labelledby="settings-appearance">
          <h2 id="settings-appearance" className="muted-label mb-3">
            Appearance
          </h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-md">Theme</span>
            <SegmentedControl
              name="theme"
              label="Theme"
              options={THEME_OPTIONS}
              value={settings.theme}
              onChange={(value) => dispatch(setTheme(value))}
            />
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-md">Highlight color</span>
            <div role="radiogroup" aria-label="Highlight color" className="flex flex-wrap gap-1.5">
              {HIGHLIGHT_COLOR_OPTIONS.map((option) => {
                const active = settings.highlightColor === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={option.label}
                    title={option.label}
                    onClick={() => dispatch(setHighlightColor(option.value))}
                    className={[
                      'flex h-8 w-8 items-center justify-center rounded-full border-2 transition-colors',
                      active ? 'border-text' : 'border-transparent hover:border-border',
                    ].join(' ')}
                  >
                    <span
                      className="flex h-6 w-6 items-center justify-center rounded-full"
                      style={{ backgroundColor: option.swatch }}
                    >
                      {active && <Check size={13} weight="bold" className="text-white" />}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="mt-3">
            <Toggle
              label="Show Persian text"
              checked={settings.showPersian}
              onChange={(checked) => dispatch(setShowPersian(checked))}
            />
          </div>
          <div className="mt-3">
            <Toggle
              label="Lock action button to bottom-right"
              checked={settings.fabLocked}
              onChange={(checked) => dispatch(setFabLocked(checked))}
            />
          </div>
        </section>

        <section className="card" aria-labelledby="settings-library">
          <h2 id="settings-library" className="muted-label mb-3">
            Library
          </h2>
          <SelectField
            label="Words per page"
            value={settings.wordsPerPage === -1 ? 'all' : String(settings.wordsPerPage)}
            options={WORDS_PER_PAGE_OPTIONS}
            onChange={(value) =>
              dispatch(setWordsPerPage(value === 'all' ? -1 : (Number(value) as WordsPerPage)))
            }
          />
        </section>

        <section className="card" aria-labelledby="settings-video">
          <h2 id="settings-video" className="muted-label mb-3">
            Video
          </h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-md">Subtitles</span>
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
            <Toggle
              label="Follow current subtitle line"
              checked={settings.subtitleFollow}
              onChange={(checked) => dispatch(setSubtitleFollow(checked))}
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
          <div className="mt-4 border-t border-border pt-3">
            <Toggle
              label="Prefetch upcoming Persian"
              checked={settings.prefetchPersian}
              onChange={(checked) => dispatch(setPrefetchPersian(checked))}
            />
            <p className="mt-1 text-xs text-muted">
              Warms upcoming subtitle words so instant taps open from cache. Playback prefetch only
              runs for the instant Persian tap modes above.
            </p>
            {settings.subtitleTap === 'queue' && settings.prefetchPersian && (
              <p className="mt-1 text-xs text-warning-strong">
                Queue only never asks for instant Persian, so playback prefetch is inactive until
                you pick one.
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
                      dispatch(
                        setPrefetchLookaheadMinutes(Number(value) as PrefetchLookaheadMinutes),
                      )
                    }
                  />
                </div>
              </>
            )}
          </div>
          <div className="mt-3">
            <SelectField
              label="Queue limit"
              value={String(settings.queueLimit)}
              options={QUEUE_LIMIT_OPTIONS}
              onChange={(value) => dispatch(setQueueLimit(Number(value) as QueueLimit))}
            />
          </div>
          <div className="mt-3">
            <SelectField
              label="Auto-fetch full meanings"
              value={String(settings.autoFetchBatchSize)}
              options={AUTO_FETCH_OPTIONS}
              onChange={(value) => dispatch(setAutoFetchBatchSize(Number(value) as 3 | 5 | 10))}
            />
          </div>
        </section>

        <section className="card" aria-labelledby="settings-ai">
          <h2 id="settings-ai" className="muted-label mb-3">
            AI
          </h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-md">Prompt version</span>
            <SegmentedControl
              name="prompt-version"
              label="Prompt version"
              options={PROMPT_OPTIONS}
              value={settings.promptVersion}
              onChange={(value) => dispatch(setPromptVersion(value))}
            />
          </div>
          <div className="mt-3">
            <SelectField
              label="Default model"
              value={settings.defaultModel}
              options={MODEL_OPTIONS}
              onChange={(value) => dispatch(setDefaultModel(value))}
            />
          </div>
          <div className="mt-3">
            <SelectField
              label="Words per AI request"
              value={String(settings.aiBatchSize)}
              options={BATCH_SIZE_OPTIONS}
              onChange={(value) => dispatch(setAiBatchSize(Number(value)))}
            />
          </div>
          {settings.promptVersion === 'detailed' && (
            <>
              <div className="mt-3">
                <SelectField
                  label="Examples per meaning"
                  value={String(settings.examplesPerMeaning)}
                  options={EXAMPLE_COUNT_OPTIONS}
                  onChange={(value) => dispatch(setExamplesPerMeaning(Number(value) as 2 | 3 | 4))}
                />
              </div>
              <div className="mt-3">
                <SelectField
                  label="Example length"
                  value={settings.exampleLength}
                  options={EXAMPLE_LENGTH_OPTIONS}
                  onChange={(value) => dispatch(setExampleLength(value as ExampleLength))}
                />
              </div>
              <div className="mt-3">
                <SelectField
                  label="Explanation length"
                  value={String(settings.explanationSentences)}
                  options={EXPLANATION_OPTIONS}
                  onChange={(value) =>
                    dispatch(setExplanationSentences(Number(value) as 1 | 2 | 3))
                  }
                />
              </div>
            </>
          )}
          <div className="mt-3">
            <SelectField
              label="AI temperature"
              value={String(settings.temperature)}
              options={TEMPERATURE_OPTIONS}
              onChange={(value) => dispatch(setTemperature(Number(value)))}
            />
          </div>
          <div className="mt-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-md">AI thinking</span>
              <SegmentedControl
                name="thinking-level"
                label="AI thinking"
                options={THINKING_OPTIONS}
                value={settings.thinkingLevel}
                onChange={(value) => dispatch(setThinkingLevel(value))}
              />
            </div>
          </div>
          <div className="mt-3">
            <Toggle
              label="Ask Gemini to proofread what I write"
              checked={settings.askForProofread}
              onChange={(checked) => dispatch(setAskForProofread(checked))}
            />
          </div>
          <div className="mt-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-md">Word form from AI</span>
              <SegmentedControl
                name="lemma-form"
                label="Word form from AI"
                options={LEMMA_FORM_OPTIONS}
                value={settings.lemmaForm}
                onChange={(value) => dispatch(setLemmaForm(value))}
              />
            </div>
          </div>
          <div className="mt-3">
            <Toggle
              label="Accept empty fields from AI"
              checked={settings.flexibleFields}
              onChange={(checked) => dispatch(setFlexibleFields(checked))}
            />
          </div>
        </section>

        <section className="card" aria-labelledby="settings-quick">
          <h2 id="settings-quick" className="muted-label mb-3">
            Quick access
          </h2>
          <div className="space-y-3">
            <Toggle
              label="Theme switch in quick menu"
              checked={settings.showQuickTheme}
              onChange={(checked) => dispatch(setShowQuickTheme(checked))}
            />
            <Toggle
              label="Persian toggle in quick menu"
              checked={settings.showQuickPersian}
              onChange={(checked) => dispatch(setShowQuickPersian(checked))}
            />
            <Toggle
              label="Sign out in quick menu"
              checked={settings.showQuickSignOut}
              onChange={(checked) => dispatch(setShowQuickSignOut(checked))}
            />
          </div>
        </section>

        <section className="card" aria-labelledby="settings-data">
          <h2 id="settings-data" className="muted-label mb-3">
            Your data
          </h2>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              className="btn btn-outline w-full"
              onClick={() => setExportFormat('backup')}
            >
              <FileArrowUp size={18} weight="bold" />
              Download backup (JSON)
            </button>
            <button
              type="button"
              className="btn btn-outline w-full"
              onClick={() => setExportFormat('words')}
            >
              <FileCsv size={18} weight="bold" />
              Export words (CSV)
            </button>
            <Link className="btn btn-outline w-full" to="/import">
              Import words
            </Link>
            <Link className="btn btn-outline w-full" to="/import?tab=backup">
              Restore a backup
            </Link>
            <Link className="btn btn-outline w-full" to="/categories">
              Manage categories and sections
            </Link>
          </div>
          <ExportDialog
            open={exportFormat !== null}
            onOpenChange={(open) => {
              if (!open) setExportFormat(null)
            }}
            query={{ scope: 'library' }}
            format={exportFormat ?? 'backup'}
          />
        </section>

        <section className="card" aria-labelledby="settings-account">
          <h2 id="settings-account" className="muted-label mb-3">
            Account
          </h2>
          <AccountSection />
        </section>
      </div>
    </div>
  )
}
