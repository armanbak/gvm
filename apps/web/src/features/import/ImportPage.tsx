import { useSearchParams } from 'react-router-dom'
import * as Tabs from '@radix-ui/react-tabs'
import { DownloadSimple, FileCsv } from '@phosphor-icons/react'
import { PageHeader } from '../../components/ui/PageHeader'
import { AiJsonPanel } from './AiJsonPanel'
import { BackupPanel } from './BackupPanel'
import { WordListPanel } from './WordListPanel'

const TABS = [
  { value: 'ai', label: 'AI answer' },
  { value: 'list', label: 'Word list' },
  { value: 'backup', label: 'Backup file' },
] as const

function triggerClass(active: boolean): string {
  return [
    'rounded-control px-3 py-2 text-sm font-semibold transition-colors',
    active ? 'bg-surface text-text shadow-card' : 'text-muted hover:text-text',
  ].join(' ')
}

/** Import / export hub: three ways in, two ways out. */
export default function ImportPage() {
  // Settings deep-links straight to a tab, so the URL is the state.
  const [params, setParams] = useSearchParams()
  const active = TABS.some((tab) => tab.value === params.get('tab'))
    ? params.get('tab')!
    : TABS[0].value

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Import & export" description="Bring words in, take backups out." />

      <section className="card mb-4" aria-labelledby="export-heading">
        <h2 id="export-heading" className="muted-label">
          Export
        </h2>
        <p className="mt-2 text-base text-muted">
          The backup keeps every category, section, meaning and example, ready to restore on another
          profile. The CSV is one row per word for a spreadsheet.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a className="btn btn-outline" href="/api/backup" download="wortschatz-backup.json">
            <DownloadSimple size={18} weight="bold" />
            Backup file (JSON)
          </a>
          <a className="btn btn-outline" href="/api/backup/csv" download="wortschatz-words.csv">
            <FileCsv size={18} weight="bold" />
            Words (CSV)
          </a>
        </div>
      </section>

      <Tabs.Root
        value={active}
        onValueChange={(value) => setParams(value === TABS[0].value ? {} : { tab: value })}
      >
        <Tabs.List
          aria-label="Import methods"
          className="flex flex-wrap gap-1 rounded-control border border-border bg-surface-2 p-1"
        >
          {TABS.map((tab) => (
            <Tabs.Trigger
              key={tab.value}
              value={tab.value}
              className={triggerClass(tab.value === 'ai')}
            >
              {tab.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value="ai" className="mt-4 focus:outline-none">
          <p className="mb-3 text-base text-muted">
            Paste the JSON a model gave you. It is checked against the same schema the AI endpoint
            uses, and nothing is saved until it passes.
          </p>
          <AiJsonPanel />
        </Tabs.Content>

        <Tabs.Content value="list" className="mt-4 focus:outline-none">
          <p className="mb-3 text-base text-muted">
            Just have words? Paste them and Gemini writes the Persian meanings, the explanations and
            the examples.
          </p>
          <WordListPanel />
        </Tabs.Content>

        <Tabs.Content value="backup" className="mt-4 focus:outline-none">
          <p className="mb-3 text-base text-muted">
            Restore a file exported from Wortschatz. Merge keeps what you have; replace starts from
            the file alone.
          </p>
          <BackupPanel />
        </Tabs.Content>
      </Tabs.Root>
    </div>
  )
}
