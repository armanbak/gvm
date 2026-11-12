import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  Circle,
  Funnel,
  GraduationCap,
  Sparkle,
} from '@phosphor-icons/react'
import {
  EMPTY_FILTERS,
  activeFilterCount,
  shuffle,
  type FilterState,
  type StoredWord,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { Spinner } from '../../components/ui/Spinner'
import {
  useListCategoriesQuery,
  useListSectionsQuery,
  useListWordsQuery,
  useRunWordActionMutation,
} from '../api/apiSlice'
import { toListQuery } from '../words/libraryState'
import { FilterSheet } from '../words/FilterSheet'
import { useWordPages } from '../words/useWordPages'
import { describeScope } from '../scope/scopeSlice'
import { FlashCard } from './FlashCard'

/** Flashcard practice: grade each card, then move on. */
export default function LearnPage({ embedded = false }: { embedded?: boolean }) {
  const selection = useAppSelector((state) => state.scope)
  const { data: categoryData } = useListCategoriesQuery()
  const { data: sectionData } = useListSectionsQuery()
  const categories = categoryData?.categories ?? []
  const sections = sectionData?.sections ?? []

  // A deleted place falls back to everything instead of an empty session.
  const scope = useMemo(() => {
    if (selection.scope === 'section' && sections.some((s) => s.id === selection.id))
      return { sectionId: selection.id as string }
    if (selection.scope === 'category' && categories.some((c) => c.id === selection.id))
      return { categoryId: selection.id as string }
    return {}
  }, [selection, sections, categories])
  const scopeKey = JSON.stringify(scope)
  // Session-only filters (type, known, starred, CEFR…): same predicates the
  // Library uses, applied server-side so large libraries stay fast.
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS)
  const [filterOpen, setFilterOpen] = useState(false)
  const filterKey = JSON.stringify(filters)
  const listQuery = useMemo(
    () => ({ ...toListQuery({ filters, sort: 'newest' }), ...scope }),
    [filters, scope],
  )
  const pages = useWordPages(listQuery, 200)
  // Same cache entry the pages hook reads: `data` being present is the only
  // reliable "loaded" signal (`isLoading` is false on the very first render,
  // before the request starts). `data` keeps the previous query's words while
  // a new place/filter combination fetches, so the build below also requires
  // `status === 'fulfilled'` for the current args — otherwise a filter change
  // would rebuild (and lock) the deck from stale words before the fresh ones
  // arrive.
  const { data: listData, status: listStatus } = useListWordsQuery({
    ...listQuery,
    limit: 200,
    cursor: undefined,
  })
  const showPersian = useAppSelector((state) => state.settings.showPersian)
  const [runAction] = useRunWordActionMutation()

  const [deck, setDeck] = useState<StoredWord[]>([])
  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [graded, setGraded] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const source = pages.words
  const { loadAll } = pages
  const builtForKey = useRef<string | null>(null)
  const deckKey = `${scopeKey}|${filterKey}`
  // A grading refetch must not reshuffle or reset the session: rebuild only
  // when the practised place or the filters change (or restarts), never on
  // new data alone. Drain every page first — the deck used to stop at the
  // first 200 words, so a big section never practised everything in it.
  useEffect(() => {
    if (!listData || listStatus !== 'fulfilled') return
    if (builtForKey.current === deckKey) return
    builtForKey.current = deckKey
    let cancelled = false
    void loadAll().then((result) => {
      if (cancelled || result.cancelled) return
      setDeck(shuffle(result.words))
      setIndex(0)
      setFlipped(false)
      setGraded(false)
    })
    return () => {
      cancelled = true
    }
  }, [deckKey, listData, listStatus, loadAll])

  const current = deck[index]
  const finished = deck.length > 0 && index >= deck.length

  const advance = () => {
    setFlipped(false)
    setGraded(false)
    setIndex((value) => value + 1)
  }

  /** Only star/status ever change here, so the discriminated union stays intact. */
  const patchCurrent = (patch: { knownStatus?: 'known' | 'unknown'; isImportant?: boolean }) =>
    setDeck((cards) =>
      cards.map((card, i) => (i === index ? ({ ...card, ...patch } as StoredWord) : card)),
    )

  async function mark(knownStatus: 'known' | 'unknown'): Promise<void> {
    if (!current || graded) return
    patchCurrent({ knownStatus })
    // Grading reveals the answer; the card stays so it can be read, and only
    // Skip / Previous remain until the next card.
    setFlipped(true)
    setGraded(true)
    try {
      await runAction({
        action: knownStatus === 'known' ? 'markKnown' : 'markUnknown',
        wordIds: [current.id],
      }).unwrap()
    } catch {
      setNote('That could not be saved. Your progress here still stands.')
    }
  }

  async function toggleStar(): Promise<void> {
    if (!current) return
    const isImportant = !current.isImportant
    patchCurrent({ isImportant })
    try {
      await runAction({
        action: isImportant ? 'markImportant' : 'unmarkImportant',
        wordIds: [current.id],
      }).unwrap()
    } catch {
      setNote('The star could not be saved.')
    }
  }

  function restart(): void {
    setDeck(shuffle(source.length > 0 ? source : (listData?.words ?? [])))
    setIndex(0)
    setFlipped(false)
    setGraded(false)
    setNote(null)
  }

  const progress = useMemo(() => {
    if (deck.length === 0) return 0
    return Math.round((Math.min(index, deck.length) / deck.length) * 100)
  }, [index, deck.length])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
        return
      if (event.key === ' ' && current) {
        event.preventDefault()
        setFlipped((value) => !value)
      }
      if (event.key === 'ArrowRight' && current && !graded) void mark('known')
      if (event.key === 'ArrowLeft' && current && !graded) void mark('unknown')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!listData) {
    return (
      <>
        {embedded ? null : (
          <PageHeader title="Learn" description="One card at a time — grade it, then move on." />
        )}
        <div className="flex justify-center py-16">
          <Spinner size={28} />
        </div>
      </>
    )
  }

  if (pages.error) {
    return (
      <>
        {embedded ? null : (
          <PageHeader title="Learn" description="One card at a time — grade it, then move on." />
        )}
        <div className="card">
          <p className="text-danger">Your words could not be loaded.</p>
          <button type="button" className="btn btn-outline mt-3" onClick={pages.refetch}>
            Try again
          </button>
        </div>
      </>
    )
  }

  const scopeLabel = describeScope(categories, sections, selection)
  const activeFilters = activeFilterCount(filters)

  const headerActions = (
    <>
      <button
        type="button"
        className="btn btn-outline"
        onClick={() => setFilterOpen(true)}
        aria-haspopup="dialog"
      >
        <Funnel size={18} />
        Filters
        {activeFilters > 0 && (
          <span className="chip bg-accent-soft px-2 text-accent-strong">{activeFilters}</span>
        )}
      </button>
      {deck.length > 0 && (
        <button type="button" className="btn btn-outline" onClick={restart}>
          <Sparkle size={18} weight="bold" />
          Shuffle again
        </button>
      )}
    </>
  )

  return (
    <>
      {embedded ? null : (
        <PageHeader
          title="Learn"
          description={`One card at a time — grade it, then move on. Practising ${scopeLabel}.`}
          actions={headerActions}
        />
      )}
      <FilterSheet
        open={filterOpen}
        filters={filters}
        onOpenChange={setFilterOpen}
        onChange={setFilters}
        onClear={() => setFilters(EMPTY_FILTERS)}
      />
      {embedded && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <p className="muted-label w-full">Practising {scopeLabel}.</p>
          {headerActions}
        </div>
      )}

      {deck.length === 0 ? (
        activeFilters > 0 ? (
          <EmptyState icon={GraduationCap} title="No words match these filters">
            Try a different combination, or clear the filters to practise everything here.
            <button
              type="button"
              className="btn btn-outline mx-auto mt-4"
              onClick={() => setFilters(EMPTY_FILTERS)}
            >
              Clear filters
            </button>
          </EmptyState>
        ) : (
          <EmptyState icon={GraduationCap} title="Nothing to review yet">
            Add words to your library first, then come back to practise them.
          </EmptyState>
        )
      ) : finished ? (
        <div className="card text-center">
          <p className="text-lg font-bold">Session complete</p>
          <p className="mt-1 text-base text-muted">
            You went through {deck.length} {deck.length === 1 ? 'card' : 'cards'}.
          </p>
          <button type="button" className="btn btn-primary mx-auto mt-4" onClick={restart}>
            Start again
          </button>
        </div>
      ) : (
        <>
          <div className="mb-3 flex items-center gap-3">
            <span className="muted-label shrink-0">
              {index + 1} / {deck.length}
            </span>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              aria-label="Session progress"
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-border"
            >
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          <FlashCard
            word={current!}
            flipped={flipped}
            showPersian={showPersian}
            onFlip={() => setFlipped((value) => !value)}
            onToggleStar={() => void toggleStar()}
          />

          {note && (
            <p role="alert" className="field-error mt-3">
              {note}
            </p>
          )}

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              className="btn btn-outline"
              disabled={graded}
              onClick={() => void mark('unknown')}
            >
              <Circle size={18} />
              Still learning
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={graded}
              onClick={() => void mark('known')}
            >
              <CheckCircle size={18} />I know this
            </button>
          </div>

          <div className="mt-2 flex justify-between">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={index === 0}
              onClick={() => {
                setFlipped(false)
                setGraded(false)
                setIndex((value) => Math.max(0, value - 1))
              }}
            >
              <ArrowLeft size={18} />
              Previous
            </button>
            <button type="button" className="btn btn-ghost" onClick={advance}>
              Skip
              <ArrowRight size={18} />
            </button>
          </div>
        </>
      )}
    </>
  )
}
