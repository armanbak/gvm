import { GraduationCap } from '@phosphor-icons/react'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'

/** Flashcard practice screen. */
export default function LearnPage() {
  return (
    <>
      <PageHeader title="Learn" description="One card at a time — flip it, then swipe." />
      <EmptyState icon={GraduationCap} title="Nothing to review yet">
        Add words to your library first, then come back to practise them.
      </EmptyState>
    </>
  )
}
