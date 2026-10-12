import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { FileArrowUp, FileCsv } from '@phosphor-icons/react'
import type { ExampleLength, LemmaForm, PromptVersion, QueueLimit, SubtitleMode, SubtitleTap, ThemeChoice, ThinkingLevel, WordsPerPage } from '@wortschatz/shared'
import { GEMINI_MODELS } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { FieldHelp } from '../../components/ui/FieldHelp'
import { PageHeader } from '../../components/ui/PageHeader'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { SelectField } from '../../components/ui/FormField'
import { Toggle } from '../../components/ui/Toggle'
import { ExportDialog } from '../export/ExportDialog'
import type { ExportFormat } from '../export/exportDownload'
import { AccountSection } from './AccountSection'
import { setAiBatchSize, setAskForProofread, setDefaultModel, setExampleLength, setExamplesPerMeaning, setExplanationSentences, setFabLocked, setFlexibleFields, setLemmaForm, setPrefetchPersian, setPromptVersion, setQueueLimit, setShowPersian, setShowQuickPersian, setShowQuickSignOut, setShowQuickTheme, setSubtitleLines, setSubtitleMode, setSubtitleTap, setTemperature, setTheme, setThinkingLevel, setWordsPerPage } from './settingsSlice'

const THEME_OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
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
  { value: 'persian', label: 'Instant Persian' },
  { value: 'queue', label: 'Queue only' },
  { value: 'ask', label: 'Ask me' },
]

const QUEUE_LIMIT_OPTIONS = [
  { value: '20', label: '20 words' },
  { value: '50', label: '50 words' },
  { value: '100', label: '100 words' },
  { value: '200', label: '200 words' },
]

/**
 * A switch with a "?" help dialog beside it. The help lives outside the
 * switch button itself — a button inside a button is invalid HTML and would
 * toggle the setting when the help is tapped.
 */
function ToggleRow({
  label,
  checked,
  onChange,
  children,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
}) {
  return (
    <div className="flex items-center gap-2">
      <FieldHelp label={label}>{children}</FieldHelp>
      <div className="min-w-0 flex-1">
        <Toggle label={label} checked={checked} onChange={onChange} />
      </div>
    </div>
  )
}

/** A segmented row label with its "?" help dialog inline. */
function RowLabel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <FieldHelp label={label}>{children}</FieldHelp>
      <span className="text-md">{label}</span>
    </span>
  )
}

/** User preferences: appearance, Persian visibility, AI defaults and account. */
export default function SettingsPage() {
  const dispatch = useAppDispatch()
  const settings = useAppSelector((state) => state.settings)
  const [exportFormat, setExportFormat] = useState<ExportFormat | null>(null)

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Settings"
        description="Appearance, AI and your data."
      />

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
          <div className="mt-3">
            <Toggle
              label="Show Persian text"
              checked={settings.showPersian}
              onChange={(checked) => dispatch(setShowPersian(checked))}
            />
          </div>
          <div className="mt-3">
            <ToggleRow
              label="Lock action button to bottom-right"
              checked={settings.fabLocked}
              onChange={(checked) => dispatch(setFabLocked(checked))}
            >
              <p>
                When off, the library + button can be dragged anywhere like an
                accessibility shortcut.
              </p>
            </ToggleRow>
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
            <RowLabel label="Subtitles">
              <p>
                On the video shows one synced, tappable line over the picture. Lines
                below shows the recent lines under the player instead.
              </p>
            </RowLabel>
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
              onChange={(value) =>
                dispatch(setSubtitleLines(Number(value) as 1 | 2 | 3 | 4 | 5))
              }
              help={
                <FieldHelp label="Subtitle lines">
                  <p>
                    How many recent subtitle lines stay visible below the video. Only
                    used in lines-below mode.
                  </p>
                </FieldHelp>
              }
            />
          </div>
          <div className="mt-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <RowLabel label="Word tap">
                <p>
                  Instant Persian shows just the Persian meaning over the word and
                  queues it. Queue only collects words silently. Ask me shows a menu
                  with both choices.
                </p>
              </RowLabel>
              <SegmentedControl
                name="subtitle-tap"
                label="Word tap"
                options={SUBTITLE_TAP_OPTIONS}
                value={settings.subtitleTap}
                onChange={(value) => dispatch(setSubtitleTap(value))}
              />
            </div>
          </div>
          <div className="mt-3">
            <SelectField
              label="Queue limit"
              value={String(settings.queueLimit)}
              options={QUEUE_LIMIT_OPTIONS}
              onChange={(value) => dispatch(setQueueLimit(Number(value) as QueueLimit))}
              help={
                <FieldHelp label="Queue limit">
                  <p>
                    How many tapped words the Watch queue holds. Once full, new
                    taps are ignored until you clear it or raise the limit.
                  </p>
                </FieldHelp>
              }
            />
          </div>
          <div className="mt-3">
            <ToggleRow
              label="Fetch Persian meaning when queuing"
              checked={settings.prefetchPersian}
              onChange={(checked) => dispatch(setPrefetchPersian(checked))}
            >
              <p>
                Looks up each queued word in the background and shows its Persian
                meaning under the queue entry, so instant views open faster.
              </p>
            </ToggleRow>
          </div>
        </section>

        <section className="card" aria-labelledby="settings-ai">
          <h2 id="settings-ai" className="muted-label mb-3">
            AI
          </h2>
          <SelectField
            label="Default model"
            value={settings.defaultModel}
            options={MODEL_OPTIONS}
            onChange={(value) => dispatch(setDefaultModel(value))}
          />
          <div className="mt-3">
            <SelectField
              label="Words per AI request"
              value={String(settings.aiBatchSize)}
              options={BATCH_SIZE_OPTIONS}
              onChange={(value) => dispatch(setAiBatchSize(Number(value)))}
              help={
                <FieldHelp label="Words per AI request">
                  <p>
                    Fewer words per request means fewer cut-off answers. Invalid retries
                    always go one by one.
                  </p>
                </FieldHelp>
              }
            />
          </div>
          {settings.promptVersion === 'detailed' && (
            <>
              <div className="mt-3">
                <SelectField
                  label="Examples per meaning"
                  value={String(settings.examplesPerMeaning)}
                  options={EXAMPLE_COUNT_OPTIONS}
                  onChange={(value) =>
                    dispatch(setExamplesPerMeaning(Number(value) as 2 | 3 | 4))
                  }
                />
              </div>
              <div className="mt-3">
                <SelectField
                  label="Example length"
                  value={settings.exampleLength}
                  options={EXAMPLE_LENGTH_OPTIONS}
                  onChange={(value) =>
                    dispatch(setExampleLength(value as ExampleLength))
                  }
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
              help={
                <FieldHelp label="AI temperature">
                  <p>
                    Lower is more exact — best for Persian meanings. Higher is more
                    creative. Applies to word generation.
                  </p>
                </FieldHelp>
              }
            />
          </div>
          <div className="mt-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <RowLabel label="AI thinking">
                <p>
                  How hard the model thinks before writing entries. Higher is better for
                  Persian nuance but slower. Applies to word generation.
                </p>
              </RowLabel>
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
            <div className="flex flex-wrap items-center justify-between gap-3">
              <RowLabel label="Prompt version">
                <p>
                  Detailed writes longer entries with “Don’t confuse with” notes. Classic
                  is the shorter previous prompt.
                </p>
              </RowLabel>
              <SegmentedControl
                name="prompt-version"
                label="Prompt version"
                options={PROMPT_OPTIONS}
                value={settings.promptVersion}
                onChange={(value) => dispatch(setPromptVersion(value))}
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
              <RowLabel label="Word form from AI">
                <p>
                  As typed keeps “ging” as “ging”; infinitive turns conjugated verbs into
                  “gehen”; base form also strips nouns and adjectives down to their base
                  form.
                </p>
              </RowLabel>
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
            <ToggleRow
              label="Accept empty fields from AI"
              checked={settings.flexibleFields}
              onChange={(checked) => dispatch(setFlexibleFields(checked))}
            >
              <p>
                When on, words with fields that do not exist — like an adjective without
                a superlative — are kept instead of rejected.
              </p>
            </ToggleRow>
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
