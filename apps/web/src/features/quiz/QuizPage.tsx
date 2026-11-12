import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, List, Play, WarningCircle } from '@phosphor-icons/react'
import { buildArticleQuestions, buildVerbPrepQuestions, verbPrepSources } from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { Spinner } from '../../components/ui/Spinner'
import {
  useListCategoriesQuery,
  useListSectionsQuery,
} from '../api/apiSlice'
import { describeScope } from '../scope/scopeSlice'
import { useWordPages } from '../words/useWordPages'
import { QuestionCard, type QuizQuestion } from './QuestionCard'

type Mode = 'articles' | 'verbprep'

const MODE_COPY: Record<Mode, { title: string; blurb: string }> = {
  articles: { title: 'Articles', blurb: 'der, die or das — one guess each time.' },
  verbprep: { title: 'Verb + preposition', blurb: 'Fill the blank with the right preposition.' },
}

/** Multiple-choice practice built from the words already in the library. */
export default function QuizPage({ embedded = false }: { embedded?: boolean }) {
  const selection = useAppSelector((state) => state.scope)
  const { data: categoryData } = useListCategoriesQuery()
  const { data: sectionData } = useListSectionsQuery()
  const categories = categoryData?.categories ?? []
  const sections = sectionData?.sections ?? []

  // A deleted place falls back to everything instead of an empty quiz.
  const scope = useMemo(() => {
    if (selection.scope === 'section' && sections.some((s) => s.id === selection.id))
      return { sectionId: selection.id as string }
    if (selection.scope === 'category' && categories.some((c) => c.id === selection.id))
      return { categoryId: selection.id as string }
    return {}
  }, [selection, sections, categories])
  const pages = useWordPages(scope, 200)
  const { loadAll } = pages
  // A section can hold thousands of words: quiz on all of them, not just the
  // first page the list query happens to return.
  useEffect(() => {
    void loadAll()
  }, [loadAll])
  const words = pages.words
  const scopeLabel = describeScope(categories, sections, selection)

  const [mode, setMode] = useState<Mode | null>(null)
  const [questions, setQuestions] = useState<QuizQuestion[]>([])
  const [current, setCurrent] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [score, setScore] = useState(0)

  const nounCount = useMemo(() => words.filter((w) => w.type === 'noun').length, [words])
  const prepCount = useMemo(() => verbPrepSources(words).length, [words])

  function start(next: Mode): void {
    // Practice covers the whole scope: every noun or verb in the selected
    // section/category becomes a question, not just the first ten.
    const sources = next === 'verbprep' ? verbPrepSources(words) : []
    const built =
      next === 'articles'
        ? buildArticleQuestions(words, words.length)
        : buildVerbPrepQuestions(sources, sources.length)
    setQuestions(built)
    setMode(next)
    setCurrent(0)
    setPicked(null)
    setScore(0)
  }

  function pick(option: string): void {
    if (picked !== null || !questions[current]) return
    setPicked(option)
    if (option === questions[current].correct) setScore((value) => value + 1)
  }

  function next(): void {
    setPicked(null)
    setCurrent((value) => value + 1)
  }

  const header = embedded ? null : (
    <PageHeader
      title="Quiz"
      description={`Short multiple-choice rounds from your own words. Practising ${scopeLabel}.`}
    />
  )

  if (pages.isLoading) {
    return (
      <>
        {header}
        <div className="flex justify-center py-16">
          <Spinner size={28} />
        </div>
      </>
    )
  }

  if (pages.error) {
    return (
      <>
        {header}
        <div className="card">
          <p className="text-danger">Your words could not be loaded.</p>
          <button type="button" className="btn btn-outline mt-3" onClick={pages.refetch}>
            Try again
          </button>
        </div>
      </>
    )
  }

  if (words.length === 0) {
    return (
      <>
        {header}
        <EmptyState icon={List} title="Nothing to quiz on yet">
          Add words to your library first, then come back to test yourself.
        </EmptyState>
      </>
    )
  }

  if (mode === null) {
    return (
      <>
        {header}
        <div className="grid gap-3 sm:grid-cols-2">
          {(['articles', 'verbprep'] as Mode[]).map((option) => {
            const available = option === 'articles' ? nounCount : prepCount
            return (
              <button
                key={option}
                type="button"
                disabled={available === 0 || pages.isLoadingAll}
                onClick={() => start(option)}
                className="card text-left transition-colors hover:border-muted disabled:opacity-50"
              >
                <p className="text-lg font-bold">{MODE_COPY[option].title}</p>
                <p className="mt-1 text-base text-muted">{MODE_COPY[option].blurb}</p>
                <p className="muted-label mt-3">
                  {pages.isLoadingAll
                    ? 'Loading every word…'
                    : available === 0
                      ? 'No words ready for this one yet'
                      : `${available} ${available === 1 ? 'entry' : 'entries'} available`}
                </p>
              </button>
            )
          })}
        </div>
      </>
    )
  }

  if (current >= questions.length) {
    const perfect = score === questions.length
    return (
      <>
        {header}
        <div className="card text-center">
          <p className="text-3xl font-bold">
            {score} / {questions.length}
          </p>
          <p className="mt-2 text-base text-muted">
            {perfect
              ? 'Every answer was right. Nicely done.'
              : 'Worth another round — the misses will come back.'}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn btn-primary" onClick={() => start(mode)}>
              <Play size={18} weight="bold" />
              Again
            </button>
            <button type="button" className="btn btn-outline" onClick={() => setMode(null)}>
              Other mode
            </button>
          </div>
        </div>
      </>
    )
  }

  const question = questions[current]!
  return (
    <>
      <PageHeader
        title={MODE_COPY[mode].title}
        description={`${current + 1} of ${questions.length} · ${score} correct`}
        actions={
          <button type="button" className="btn btn-ghost" onClick={() => setMode(null)}>
            Change mode
          </button>
        }
      />

      <QuestionCard question={question} picked={picked} onPick={pick} />

      {picked !== null && (
        <button type="button" className="btn btn-primary mt-3 w-full" onClick={next}>
          {current + 1 === questions.length ? 'See results' : 'Next question'}
          <ArrowRight size={18} />
        </button>
      )}

      {questions.length < 4 && (
        <p className="mt-3 flex items-start gap-2 text-base text-muted">
          <WarningCircle size={16} className="mt-0.5 shrink-0" />
          This round is short because only {questions.length} of your words fit this mode.
        </p>
      )}
    </>
  )
}
