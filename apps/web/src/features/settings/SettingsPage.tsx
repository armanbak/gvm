import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FileArrowUp, FileCsv } from '@phosphor-icons/react'
import type { WordsPerPage } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { PageHeader } from '../../components/ui/PageHeader'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { SelectField } from '../../components/ui/FormField'
import { Toggle } from '../../components/ui/Toggle'
import { ExportDialog } from '../export/ExportDialog'
import type { ExportFormat } from '../export/exportDownload'
import { AccountSection } from './AccountSection'
import { AiSection } from './AiSection'
import { AppearanceSection } from './AppearanceSection'
import { NavigationSection } from './NavigationSection'
import { PlayerSection } from './PlayerSection'
import { ReadingSection } from './ReadingSection'
import {
  setShowDuplicates,
  setShowQuickAccounts,
  setShowQuickPersian,
  setShowQuickSignOut,
  setShowQuickTheme,
  setWordsPerPage,
} from './settingsSlice'

const WORDS_PER_PAGE_OPTIONS = [
  { value: '10', label: '10 words' },
  { value: '25', label: '25 words' },
  { value: '50', label: '50 words' },
  { value: '100', label: '100 words' },
  { value: 'all', label: 'All words' },
]

const TABS = [
  { value: 'interface', label: 'Interface' },
  { value: 'ai', label: 'AI' },
  { value: 'player', label: 'Player' },
  { value: 'read', label: 'Read' },
  { value: 'account', label: 'Account' },
] as const

type SettingsTab = (typeof TABS)[number]['value']

const TAB_IDS = new Set<string>(TABS.map((tab) => tab.value))

/** User preferences, split into interface, AI, player and account tabs. */
export default function SettingsPage() {
  const dispatch = useAppDispatch()
  const settings = useAppSelector((state) => state.settings)
  const [exportFormat, setExportFormat] = useState<ExportFormat | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const requested = searchParams.get('tab') ?? 'interface'
  const tab: SettingsTab = TAB_IDS.has(requested) ? (requested as SettingsTab) : 'interface'

  function selectTab(value: SettingsTab): void {
    const next = new URLSearchParams(searchParams)
    next.set('tab', value)
    setSearchParams(next, { replace: true })
  }

  return (
    <div className="mx-auto max-w-3xl" data-surface="ui">
      <PageHeader title="Settings" description="Interface, AI, player, reading and your account." />

      <div className="sticky top-0 z-10 -mx-1 mb-3 bg-bg/85 px-1 py-2 backdrop-blur">
        <SegmentedControl
          name="settings-tab"
          label="Settings section"
          options={TABS.map((item) => ({ value: item.value, label: item.label }))}
          value={tab}
          onChange={selectTab}
        />
      </div>

      {tab === 'interface' && (
        <div className="space-y-3">
          <AppearanceSection />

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
            <div className="mt-3">
              <Toggle
                label="Show duplicates button"
                checked={settings.showDuplicates}
                onChange={(checked) => dispatch(setShowDuplicates(checked))}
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
              <Toggle
                label="Profile switcher in quick menu"
                checked={settings.showQuickAccounts}
                onChange={(checked) => dispatch(setShowQuickAccounts(checked))}
              />
            </div>
          </section>

          <NavigationSection />
        </div>
      )}

      {tab === 'ai' && <AiSection />}

      {tab === 'player' && <PlayerSection />}

      {tab === 'read' && <ReadingSection />}

      {tab === 'account' && (
        <div className="space-y-3">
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
          </section>

          <section className="card" aria-labelledby="settings-account">
            <h2 id="settings-account" className="muted-label mb-3">
              Account
            </h2>
            <AccountSection />
          </section>
        </div>
      )}

      <ExportDialog
        open={exportFormat !== null}
        onOpenChange={(open) => {
          if (!open) setExportFormat(null)
        }}
        query={{ scope: 'library' }}
        format={exportFormat ?? 'backup'}
      />
    </div>
  )
}
