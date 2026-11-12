import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import * as Tabs from '@radix-ui/react-tabs'
import { motion, useReducedMotion } from 'framer-motion'
import { DownloadSimple, FileCsv } from '@phosphor-icons/react'
import { PageHeader } from '../../components/ui/PageHeader'
import { ExportDialog } from '../export/ExportDialog'
import type { ExportFormat } from '../export/exportDownload'
import { AiJsonPanel } from './AiJsonPanel'
import { BackupPanel } from './BackupPanel'
import { PhotoPanel } from './PhotoPanel'
import { WordListPanel } from './WordListPanel'

const TABS = [
  { value: 'ai', label: 'AI answer' },
  { value: 'list', label: 'Word list' },
  { value: 'photo', label: 'Photo' },
  { value: 'backup', label: 'Backup file' },
] as const

function Trigger({
  value,
  label,
  active,
  still,
}: {
  value: string
  label: string
  active: boolean
  still: boolean
}) {
  return (
    <Tabs.Trigger
      value={value}
      className={[
        'relative rounded-control px-3 py-2 text-sm font-semibold transition-colors',
        active ? 'text-text' : 'text-muted hover:text-text',
      ].join(' ')}
    >
      {active && !still && (
        <motion.span
          layoutId="import-tab-highlight"
          className="absolute inset-0 rounded-control bg-surface shadow-card"
          transition={{ type: 'spring', stiffness: 480, damping: 38 }}
        />
      )}
      <span className="relative">{label}</span>
    </Tabs.Trigger>
  )
}

/** Import / export hub: three ways in, two ways out. */
export default function ImportPage() {
  // Settings deep-links straight to a tab, so the URL is the state.
  const [params, setParams] = useSearchParams()
  const active = TABS.some((tab) => tab.value === params.get('tab'))
    ? params.get('tab')!
    : TABS[0].value
  const [exportFormat, setExportFormat] = useState<ExportFormat | null>(null)
  const still = useReducedMotion() ?? false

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
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setExportFormat('backup')}
          >
            <DownloadSimple size={18} weight="bold" />
            Backup file (JSON)
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setExportFormat('words')}
          >
            <FileCsv size={18} weight="bold" />
            Words (CSV)
          </button>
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
            <Trigger
              key={tab.value}
              value={tab.value}
              label={tab.label}
              active={tab.value === active}
              still={still}
            />
          ))}
        </Tabs.List>

        <Tabs.Content value="ai" className="mt-4 focus:outline-none">
          <p className="mb-3 text-base text-muted">
            Paste the JSON a model gave you. Both export files and a bare answer are accepted, code
            fences and all, and nothing is saved until it passes.
          </p>
          <AiJsonPanel />
        </Tabs.Content>

        <Tabs.Content value="list" className="mt-4 focus:outline-none">
          <p className="mb-3 text-base text-muted">
            Just have words? Paste them and Gemini writes the Persian meanings, the explanations and
            the examples, ten at a time.
          </p>
          <WordListPanel />
        </Tabs.Content>

        <Tabs.Content value="photo" className="mt-4 focus:outline-none">
          <PhotoPanel />
        </Tabs.Content>

        <Tabs.Content value="backup" className="mt-4 focus:outline-none">          <p className="mb-3 text-base text-muted">
            Restore a file exported from Wortschatz. Merge shows you what is changing; replace
            starts from the file alone.
          </p>
          <BackupPanel />
        </Tabs.Content>
      </Tabs.Root>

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
