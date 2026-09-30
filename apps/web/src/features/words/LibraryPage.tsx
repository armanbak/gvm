import { Books } from '@phosphor-icons/react'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'

/** Home screen: categories, sections and the word list. Filled in during phase 4. */
export default function LibraryPage() {
  return (
    <>
      <PageHeader title="Library" description="Your German vocabulary, organised your way." />
      <EmptyState icon={Books} title="Your library is empty">
        Words are added with AI. Use the + button to open the AI add dialog.
      </EmptyState>
    </>
  )
}
