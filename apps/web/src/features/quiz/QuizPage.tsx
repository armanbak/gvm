import { Question } from '@phosphor-icons/react'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'

/** Quiz hub: pick the article quiz or the verb + preposition quiz. */
export default function QuizPage() {
  return (
    <>
      <PageHeader title="Quiz" description="Quick checks that give instant feedback." />
      <EmptyState icon={Question} title="No questions available yet">
        The article quiz needs nouns and the preposition quiz needs verbs with a preposition.
      </EmptyState>
    </>
  )
}
