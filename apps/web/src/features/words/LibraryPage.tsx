import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Plus, Sparkle, SquaresFour } from '@phosphor-icons/react'
import {
  activeFilterCount,
  type BulkWordsAction,
  type ExportQuery,
  type StoredWord,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { PageHeader } from '../../components/ui/PageHeader'
import {
  useListCategoriesQuery,
  useListSectionsQuery,
  useRunWordActionMutation,
} from '../api/apiSlice'
import { AiDialog } from '../ai/AiDialog'
import { ExportDialog } from '../export/ExportDialog'
import { FilterBar } from './FilterBar'
import { LibraryMenu } from './LibraryMenu'
import { FilterSheet } from './FilterSheet'
import { ScopeRail } from './ScopeRail'
import { SelectBar } from './SelectBar'
import { WordList } from './WordList'
import { toListQuery, useLibraryState } from './libraryState'
import { useWordPages } from './useWordPages'

const ACTION_LABEL: Partial<Record<BulkWordsAction['action'], string>> = {
  markImportant: 'starred',
  unmarkImportant: 'unstarred',
  markKnown: 'marked as known',
  markUnknown: 'moved back to learning',
  deleteAll: 'deleted',
  move: 'moved',
}

/** Home screen: scope rail, filters, the word list and the bulk action bar. */
export default function LibraryPage() {
  const { scopeType, scopeId } = useParams()
  const showPersian = useAppSelector((state) => state.settings.showPersian)
  const { data: categoryData } = useListCategoriesQuery()
  const { data: sectionData } = useListSectionsQuery()
  const categories = categoryData?.categories ?? []
  const sections = sectionData?.sections ?? []
  const { state, update, clearFilters } = useLibraryState()
  const [runAction, actionState] = useRunWordActionMutation()

  const scope = useMemo(() => {
    if (scopeType === 'section' && scopeId) return { sectionId: scopeId }
    if (scopeType === 'category' && scopeId) return { categoryId: scopeId }
    return {}
  }, [scopeType, scopeId])

  const pages = useWordPages(useMemo(() => ({ ...toListQuery(state), ...scope }), [state, scope]))
  const words = pages.words

  const [filterSheetOpen, setFilterSheetOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [status, setStatus] = useState<string | null>(null)

  useEffect(() => {
    if (!status) return
    const timer = setTimeout(() => setStatus(null), 3000)
    return () => clearTimeout(timer)
  }, [status])

  const category = scopeType === 'category' ? categories.find((c) => c.id === scopeId) : undefined
  const section = scopeType === 'section' ? sections.find((s) => s.id === scopeId) : undefined
  const parent = section ? categories.find((c) => c.id === section.categoryId) : undefined

  const title = section?.name ?? category?.name ?? 'Library'
  const description = section
    ? `Every word in ${section.name}${parent ? ` · ${parent.name}` : ''}.`
    : category
      ? `All words filed under ${category.name}.`
      : 'Your German vocabulary, organised your way.'

  const filtered = activeFilterCount(state.filters) > 0
  const ids = useMemo(() => [...selected], [selected])
  const scopeQuery = useMemo<ExportQuery>(() => {
    if (scopeType === 'section' && scopeId) return { scope: 'section', id: scopeId }
    if (scopeType === 'category' && scopeId) return { scope: 'category', id: scopeId }
    return { scope: 'library' }
  }, [scopeType, scopeId])
  const selectionQuery = useMemo<ExportQuery>(
    () => ({ scope: 'selection', ids: ids.join(',') }),
    [ids],
  )
  const { reset } = pages

  const run = useCallback(
    async (action: BulkWordsAction['action'], wordIds: string[], extra?: object) => {
      if (wordIds.length === 0) return
      try {
        const result = await runAction({ action, wordIds, ...extra }).unwrap()
        const count = result.affected || wordIds.length
        setStatus(`${count} ${count === 1 ? 'word' : 'words'} ${ACTION_LABEL[action] ?? 'updated'}`)
        reset()
        if (action === 'deleteAll' || action === 'move') {
          setSelected(new Set())
          setSelectMode(false)
        }
      } catch {
        setStatus('That did not work. Please try again.')
      }
    },
    [runAction, reset],
  )

  const toggleSelect = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const toggleImportant = (word: StoredWord) =>
    void run(word.isImportant ? 'unmarkImportant' : 'markImportant', [word.id])
  const toggleKnown = (word: StoredWord) =>
    void run(word.knownStatus === 'known' ? 'markUnknown' : 'markKnown', [word.id])

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={
          !selectMode ? (
            <>
              <button type="button" className="btn btn-outline" onClick={() => setAiOpen(true)}>
                <Sparkle size={18} weight="bold" />
                Add with AI
              </button>
              <Link className="btn btn-primary" to="/words/new">
                <Plus size={18} weight="bold" />
                New word
              </Link>
              {words.length > 0 && (
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setSelectMode(true)}
                >
                  <SquaresFour size={18} />
                  Select
                </button>
              )}
              <LibraryMenu query={scopeQuery} />
            </>
          ) : undefined
        }
      />

      <ScopeRail
        categories={categories}
        sections={sections}
        activeCategoryId={scopeType === 'category' ? scopeId : section?.categoryId}
        activeSectionId={scopeType === 'section' ? scopeId : undefined}
      />

      <div className="my-3">
        <FilterBar
          q={state.filters.q}
          sort={state.sort}
          activeFilters={filtered ? activeFilterCount(state.filters) : 0}
          onSearch={(q) => update({ filters: { ...state.filters, q } })}
          onSort={(sort) => update({ sort })}
          onOpenFilters={() => setFilterSheetOpen(true)}
        />
      </div>

      <AiDialog
        open={aiOpen}
        onOpenChange={setAiOpen}
        mode="save"
        onSaved={() => {
          pages.reset()
          setSelected(new Set())
        }}
      />

      <WordList
        words={words}
        isLoading={pages.isLoading}
        isFetchingMore={pages.isFetchingMore}
        error={pages.error}
        hasMore={pages.hasMore}
        showPersian={showPersian}
        filtered={filtered}
        selectMode={selectMode}
        selectedIds={selected}
        onLoadMore={pages.loadMore}
        onRetry={pages.refetch}
        onClearFilters={clearFilters}
        onToggleSelect={toggleSelect}
        onToggleImportant={toggleImportant}
        onToggleKnown={toggleKnown}
      />

      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} query={selectionQuery} />

      <FilterSheet
        open={filterSheetOpen}
        filters={state.filters}
        onOpenChange={setFilterSheetOpen}
        onChange={(filters) => update({ filters })}
        onClear={clearFilters}
      />

      {status && !selectMode && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full border border-border bg-surface px-4 py-2 text-center text-sm font-semibold shadow-card"
        >
          {status}
        </div>
      )}

      {selectMode && (
        <SelectBar
          count={ids.length}
          total={words.length}
          busy={actionState.isLoading}
          status={status}
          categories={categories}
          sections={sections}
          onRun={(action) => void run(action, ids)}
          onMove={(sectionId) => void run('move', ids, { targetSectionId: sectionId })}
          onDelete={() => void run('deleteAll', ids)}
          onExport={() => setExportOpen(true)}
          onSelectAll={() =>
            setSelected(
              ids.length === words.length ? new Set() : new Set(words.map((word) => word.id)),
            )
          }
          onClear={() => {
            setSelected(new Set())
            setSelectMode(false)
          }}
        />
      )}
    </>
  )
}
