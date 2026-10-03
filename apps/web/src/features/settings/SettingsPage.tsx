import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FileArrowUp, FileCsv } from '@phosphor-icons/react'
import type { ThemeChoice } from '@wortschatz/shared'
import { GEMINI_MODELS } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { PageHeader } from '../../components/ui/PageHeader'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { SelectField } from '../../components/ui/FormField'
import { Toggle } from '../../components/ui/Toggle'
import { ExportDialog } from '../export/ExportDialog'
import type { ExportFormat } from '../export/exportDownload'
import { AccountSection } from './AccountSection'
import { setAskForProofread, setDefaultModel, setShowPersian, setTheme, setVerbsToInfinitive } from './settingsSlice'

const THEME_OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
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
          <div className="mt-3">
            <Toggle
              label="Show Persian text"
              checked={settings.showPersian}
              onChange={(checked) => dispatch(setShowPersian(checked))}
            />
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
            <Toggle
              label="Ask Gemini to proofread what I write"
              checked={settings.askForProofread}
              onChange={(checked) => dispatch(setAskForProofread(checked))}
            />
          </div>
          <div className="mt-3">
            <Toggle
              label="Return the infinitive for conjugated verbs"
              checked={settings.verbsToInfinitive}
              onChange={(checked) => dispatch(setVerbsToInfinitive(checked))}
            />
            <p className="mt-1 text-sm text-muted">
              When on, AI turns forms like “geht”, “ging” or “gegangen” into the infinitive
              entry (“gehen”).
            </p>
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
