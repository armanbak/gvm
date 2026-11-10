import { Suspense, lazy } from 'react'
import { useSearchParams } from 'react-router-dom'
import * as Tabs from '@radix-ui/react-tabs'
import { motion, useReducedMotion } from 'framer-motion'
import { PageHeader } from '../../components/ui/PageHeader'
import { Spinner } from '../../components/ui/Spinner'

const PracticeTab = lazy(() => import('./LearnPage'))
const QuizTab = lazy(() => import('../quiz/QuizPage'))
const VerbsTab = lazy(() => import('../words/VerbGroupsPage'))
const ExamsTab = lazy(() => import('../exams/ExamTab'))

const TABS = [
  { value: 'practice', label: 'Practice' },
  { value: 'quiz', label: 'Quiz' },
  { value: 'verbs', label: 'Verbs' },
  { value: 'exams', label: 'Exams' },
] as const

type LearnTab = (typeof TABS)[number]['value']

function tabOf(param: string | null): LearnTab {
  return TABS.some((tab) => tab.value === param) ? (param as LearnTab) : 'practice'
}

/** Practice, quiz, verb groups and exam training in one place: the tab is in the URL. */
export default function LearnTabs() {
  const [params, setParams] = useSearchParams()
  const active = tabOf(params.get('tab'))
  const still = useReducedMotion() ?? false

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Learn" description="Practise your words your way." />

      <Tabs.Root
        value={active}
        onValueChange={(value) => setParams(value === 'practice' ? {} : { tab: value })}
      >
        <Tabs.List
          aria-label="Learn methods"
          className="flex flex-wrap gap-1 rounded-control border border-border bg-surface-2 p-1"
        >
          {TABS.map((tab) => (
            <Tabs.Trigger
              key={tab.value}
              value={tab.value}
              className={[
                'relative rounded-control px-3 py-2 text-sm font-semibold transition-colors',
                active === tab.value ? 'text-text' : 'text-muted hover:text-text',
              ].join(' ')}
            >
              {active === tab.value && !still && (
                <motion.span
                  layoutId="learn-tab-highlight"
                  className="absolute inset-0 rounded-control bg-surface shadow-card"
                  transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                />
              )}
              <span className="relative">{tab.label}</span>
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value="practice" className="mt-4 focus:outline-none">
          <Suspense
            fallback={
              <div className="flex justify-center py-16">
                <Spinner size={28} />
              </div>
            }
          >
            <PracticeTab embedded />
          </Suspense>
        </Tabs.Content>

        <Tabs.Content value="quiz" className="mt-4 focus:outline-none">
          <Suspense
            fallback={
              <div className="flex justify-center py-16">
                <Spinner size={28} />
              </div>
            }
          >
            <QuizTab embedded />
          </Suspense>
        </Tabs.Content>

        <Tabs.Content value="verbs" className="mt-4 focus:outline-none">
          <Suspense
            fallback={
              <div className="flex justify-center py-16">
                <Spinner size={28} />
              </div>
            }
          >
            <VerbsTab embedded />
          </Suspense>
        </Tabs.Content>

        <Tabs.Content value="exams" className="mt-4 focus:outline-none">
          <Suspense
            fallback={
              <div className="flex justify-center py-16">
                <Spinner size={28} />
              </div>
            }
          >
            <ExamsTab />
          </Suspense>
        </Tabs.Content>
      </Tabs.Root>
    </div>
  )
}
