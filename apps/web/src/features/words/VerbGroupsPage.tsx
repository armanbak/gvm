import { ListChecks } from '@phosphor-icons/react'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'

/** All verbs grouped by their base verb (geben → abgeben, aufgeben, …). */
export default function VerbGroupsPage() {
  return (
    <>
      <PageHeader title="Verb groups" description="Verbs that share one base verb, together." />
      <EmptyState icon={ListChecks} title="No verbs yet">
        Add your first verb from the Library with the + button.
      </EmptyState>
    </>
  )
}
