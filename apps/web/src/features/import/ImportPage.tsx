import { ClipboardText } from '@phosphor-icons/react'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'

/** Import / export hub: paste an AI answer, import a word list, or restore a backup. */
export default function ImportPage() {
  return (
    <>
      <PageHeader title="Import & export" description="Bring words in, take backups out." />
      <EmptyState icon={ClipboardText} title="Nothing imported yet">
        Paste the JSON an AI model produced, or import a Wortschatz backup file.
      </EmptyState>
    </>
  )
}
