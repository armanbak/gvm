import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FileArrowUp, FileCsv } from '@phosphor-icons/react'
import type { LemmaForm, PromptVersion, ThemeChoice, ThinkingLevel, WordsPerPage } from '@wortschatz/shared'
import { GEMINI_MODELS } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { PageHeader } from '../../components/ui/PageHeader'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { SelectField } from '../../components/ui/FormField'
import { Toggle } from '../../components/ui/Toggle'
import { ExportDialog } from '../export/ExportDialog'
import type { ExportFormat } from '../export/exportDownload'
import { AccountSection } from './AccountSection'
import { setAiBatchSize, setAskForProofread, setDefaultModel, setFabLocked, setFlexibleFields, setLemmaForm, setPromptVersion, setShowPersian, setShowQuickPersian, setShowQuickSignOut, setShowQuickTheme, setTemperature, setTheme, setThinkingLevel, setWordsPerPage } from './settingsSlice'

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
            <Toggle
              label="Lock action button to bottom-right"
              checked={settings.fabLocked}
              onChange={(checked) => dispatch(setFabLocked(checked))}
            />
            <p className="mt-1 text-sm text-muted">
              When off, the library + button can be dragged anywhere like an accessibility
              shortcut.
            </p>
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
          <p className="mt-1 text-sm text-muted">
            How many words load at once in the library. All words loads everything, which
            can be slow for big libraries.
          </p>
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
            />
            <p className="mt-1 text-sm text-muted">
              Fewer words per request means fewer cut-off answers. Invalid retries always
              go one by one.
            </p>
          </div>
          <div className="mt-3">
            <SelectField
              label="AI temperature"
              value={String(settings.temperature)}
              options={TEMPERATURE_OPTIONS}
              onChange={(value) => dispatch(setTemperature(Number(value)))}
            />
            <p className="mt-1 text-sm text-muted">
              Lower is more exact — best for Persian meanings. Higher is more creative.
              Applies to word generation.
            </p>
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
            <p className="mt-1 text-sm text-muted">
              How hard the model thinks before writing entries. Higher is better for
              Persian nuance but slower. Applies to word generation.
            </p>
          </div>
          <div className="mt-3">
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
            <p className="mt-1 text-sm text-muted">
              Detailed writes longer entries with “Don’t confuse with” notes. Classic is
              the shorter previous prompt.
            </p>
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
            <p className="mt-1 text-sm text-muted">
              As typed keeps “ging” as “ging”; infinitive turns conjugated verbs into “gehen”;
              base form also strips nouns and adjectives down to their base form.
            </p>
          </div>
          <div className="mt-3">
            <Toggle
              label="Accept empty fields from AI"
              checked={settings.flexibleFields}
              onChange={(checked) => dispatch(setFlexibleFields(checked))}
            />
            <p className="mt-1 text-sm text-muted">
              When on, words with fields that do not exist — like an adjective without
              a superlative — are kept instead of rejected.
            </p>
          </div>
        </section>

        <section className="card" aria-labelledby="settings-quick">
          <h2 id="settings-quick" className="muted-label mb-3">
            Quick access
          </h2>
          <p className="mb-3 text-sm text-muted">
            Choose what the gear menu in each page header shows.
          </p>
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
