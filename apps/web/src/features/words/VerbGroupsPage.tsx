import { useEffect, useMemo, useState } from 'react'
import { CaretDown, SquaresFour } from '@phosphor-icons/react'
import { verbGroupKey, type StoredWord } from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { Spinner } from '../../components/ui/Spinner'
import { useListCategoriesQuery, useListSectionsQuery } from '../api/apiSlice'
import { useWordCardActions } from './useWordCardActions'
import { useWordPages } from './useWordPages'
import { WordCard } from './WordCard'

interface Group {
  key: string
  label: string
  words: StoredWord[]
}

function isVerb(word: StoredWord): word is Extract<StoredWord, { type: 'verb' }> {
  return word.type === 'verb'
}

/** Every verb as its library card, under collapsible base-form groups. */
export default function VerbGroupsPage({ embedded = false }: { embedded?: boolean }) {
  const showPersian = useAppSelector((state) => state.settings.showPersian)
  const { data: categoryData } = useListCategoriesQuery()
  const { data: sectionData } = useListSectionsQuery()
  const categories = categoryData?.categories ?? []
  const sections = sectionData?.sections ?? []
  const pages = useWordPages({}, 200)
  const [status, setStatus] = useState<string | null>(null)

  useEffect(() => {
    if (!status) return
    const timer = setTimeout(() => setStatus(null), 3000)
    return () => clearTimeout(timer)
  }, [status])

  const cards = useWordCardActions({
    categories,
    sections,
    onListChanged: pages.reset,
    onRefresh: pages.refetch,
    onPatch: pages.patchWords,
    onRemove: pages.removeWords,
    notify: setStatus,
  })

  // Lone verbs have no family to show: only base forms with two or more verbs.
  const groups = useMemo<Group[]>(() => {
    const byKey = new Map<string, StoredWord[]>()
    for (const word of pages.words.filter(isVerb)) {
      const key = verbGroupKey(word.lemma, word.details.mainVerb, word.details.isSeparable)
      byKey.set(key, [...(byKey.get(key) ?? []), word])
    }
    return [...byKey.entries()]
      .map(([label, words]) => ({ key: label, label, words }))
      .filter((group) => group.words.length > 1)
      .sort((a, b) => b.words.length - a.words.length || a.label.localeCompare(b.label))
  }, [pages.words])
  const hasVerbs = useMemo(() => pages.words.some(isVerb), [pages.words])

  // Groups start collapsed; tapping the base form opens its cards.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  function toggle(key: string): void {
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const header = embedded ? null : (
    <PageHeader title="Verb groups" description="Your verbs, grouped by their base form." />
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
          <p className="text-danger">Your verbs could not be loaded.</p>
          <button type="button" className="btn btn-outline mt-3" onClick={pages.refetch}>
            Try again
          </button>
        </div>
      </>
    )
  }

  if (groups.length === 0) {
    return (
      <>
        {header}
        <EmptyState icon={SquaresFour} title={hasVerbs ? 'No verb groups yet' : 'No verbs yet'}>
          {hasVerbs
            ? 'Each base form needs at least two verbs before it gets its own group.'
            : 'Verbs you add will appear here, grouped by their base form.'}
        </EmptyState>
      </>
    )
  }

  return (
    <>
      {header}
      <div className="space-y-4">
        {groups.map((group) => {
          const expanded = open.has(group.key)
          return (
            <section key={group.key} className="card" aria-labelledby={`group-${group.key}`}>
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => toggle(group.key)}
                className="flex w-full items-center justify-between gap-3 text-left"
              >
                <h2 id={`group-${group.key}`} className="text-lg font-bold">
                  {group.label}
                </h2>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="muted-label">{group.words.length} verbs</span>
                  <CaretDown
                    size={18}
                    weight="bold"
                    className={`text-muted transition-transform ${expanded ? 'rotate-180' : ''}`}
                  />
                </span>
              </button>
              {expanded && (
                <ul className="mt-3 space-y-3 border-t border-border pt-3">
                  {group.words.map((word) => (
                    <WordCard
                      key={word.id}
                      word={word}
                      showPersian={showPersian}
                      selectMode={false}
                      selected={false}
                      inSection={false}
                      onToggleSelect={() => {}}
                      onAction={cards.onAction}
                      onSetMain={cards.onSetMain}
                    />
                  ))}
                </ul>
              )}
            </section>
          )
        })}
      </div>

      {cards.node}

      {status && (
        <div
          role="status"
          className="fixed above-nav left-1/2 z-50 -translate-x-1/2 rounded-full border border-border bg-surface px-4 py-2 text-center text-sm font-semibold shadow-card"
        >
          {status}
        </div>
      )}
    </>
  )
}
