import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { SquaresFour } from '@phosphor-icons/react'
import { formatPrepOption, verbPrepSources, type VerbPrepSource } from '@wortschatz/shared'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { Spinner } from '../../components/ui/Spinner'
import { useWordPages } from './useWordPages'

interface Group {
  key: string
  label: string
  items: VerbPrepSource[]
}

/** Verbs sorted by the preposition they take, so the patterns stand out. */
export default function VerbGroupsPage() {
  const pages = useWordPages({}, 200)
  const groups = useMemo<Group[]>(() => {
    const byKey = new Map<string, VerbPrepSource[]>()
    for (const source of verbPrepSources(pages.words)) {
      const key = formatPrepOption(source.preposition, source.prepositionCase)
      byKey.set(key, [...(byKey.get(key) ?? []), source])
    }
    return [...byKey.entries()]
      .map(([label, items]) => ({ key: label, label, items }))
      .sort((a, b) => b.items.length - a.items.length || a.label.localeCompare(b.label))
  }, [pages.words])

  const header = (
    <PageHeader
      title="Verb groups"
      description="Your verbs, grouped by the preposition they take."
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
        <EmptyState icon={SquaresFour} title="No preposition verbs yet">
          Verbs that take a fixed preposition will appear here, grouped by that preposition.
        </EmptyState>
      </>
    )
  }

  return (
    <>
      {header}
      <div className="space-y-4">
        {groups.map((group) => (
          <section key={group.key} className="card" aria-labelledby={`group-${group.key}`}>
            <header className="flex items-baseline justify-between gap-3">
              <h2 id={`group-${group.key}`} className="text-lg font-bold">
                {group.label}
              </h2>
              <span className="muted-label">
                {group.items.length} {group.items.length === 1 ? 'verb' : 'verbs'}
              </span>
            </header>
            <ul className="mt-3 space-y-3 border-t border-border pt-3">
              {group.items.map((item) => (
                <li key={item.meaningId} data-selectable>
                  <p className="flex flex-wrap items-baseline gap-2">
                    <Link
                      to={`/words/${item.wordId}`}
                      className="font-semibold underline-offset-4 hover:underline"
                    >
                      {item.lemma}
                    </Link>
                    <span className="muted-label">
                      {formatPrepOption(item.preposition, item.prepositionCase)}
                    </span>
                  </p>
                  <p className="text-base text-muted">{item.examples[0]}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}
