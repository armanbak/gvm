import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Copy } from '@phosphor-icons/react'
import { activeFilterCount } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { PageHeader } from '../../components/ui/PageHeader'
import { useListCategoriesQuery, useListSectionsQuery } from '../api/apiSlice'
import { clearScope, setScope } from '../scope/scopeSlice'
import { AiDialog } from '../ai/AiDialog'
import { DuplicateDialog } from './DuplicateDialog'
import { FilterBar } from './FilterBar'
import { LibraryFab } from './LibraryFab'
import { FilterSheet } from './FilterSheet'
import { ScopeRail } from './ScopeRail'
import { SelectBar } from './SelectBar'
import { WordList } from './WordList'
import { toListQuery, useLibraryState } from './libraryState'
import { useWordCardActions } from './useWordCardActions'
import { useWordPages } from './useWordPages'

/** Home screen: scope rail, filters, the word list and the bulk action bar. */
export default function LibraryPage() {
  const location = useLocation()
  // The whole Library lives on one wildcard route so changing scope never
  // remounts the page. `/library/<type>/<id>` is parsed here instead.
  const [, , scopeType, rawScopeId] = location.pathname.split('/')
  const scopeId = rawScopeId ? decodeURIComponent(rawScopeId) : undefined
  const dispatch = useAppDispatch()
  const showPersian = useAppSelector((state) => state.settings.showPersian)
  const showDuplicates = useAppSelector((state) => state.settings.showDuplicates)
  const { data: categoryData } = useListCategoriesQuery()
  const { data: sectionData } = useListSectionsQuery()
  const categories = categoryData?.categories ?? []
  const sections = sectionData?.sections ?? []
  const { state, update, clearFilters } = useLibraryState()

  const scope = useMemo(() => {
    if (scopeType === 'section' && scopeId) return { sectionId: scopeId }
    if (scopeType === 'category' && scopeId) return { categoryId: scopeId }
    return {}
  }, [scopeType, scopeId])

  // The browsed place is global: picking a category or section here (and
  // reloading here) is what the Learn page practises. Visiting the plain
  // Library never clears it — only the All-words chip does.
  useEffect(() => {
    if (scopeType === 'section' && scopeId) dispatch(setScope({ scope: 'section', id: scopeId }))
    else if (scopeType === 'category' && scopeId)
      dispatch(setScope({ scope: 'category', id: scopeId }))
  }, [scopeType, scopeId, dispatch])

  const listQuery = useMemo(() => ({ ...toListQuery(state), ...scope }), [state, scope])
  const wordsPerPage = useAppSelector((state) => state.settings.wordsPerPage)
  const showAll = wordsPerPage === -1
  const pages = useWordPages(listQuery, showAll ? 200 : wordsPerPage)
  const words = pages.words
  // The browsed query, serialised: any change (search, filters, sort, scope)
  // is a new list, so checked words from the old one must not leak across.
  const queryKey = JSON.stringify(listQuery)

  const [filterSheetOpen, setFilterSheetOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const [duplicatesOpen, setDuplicatesOpen] = useState(false)
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [status, setStatus] = useState<string | null>(null)

  useEffect(() => {
    if (!status) return
    const timer = setTimeout(() => setStatus(null), 3000)
    return () => clearTimeout(timer)
  }, [status])

  // A new list means new words: never carry checks across it, or counts and
  // bulk actions would silently include words the reader cannot see.
  useEffect(() => {
    setSelected(new Set())
  }, [queryKey])

  // "All words" drains the whole list as soon as the first page arrives, so
  // the reader never has to tap Load more. Guarded so it fires exactly once
  // per list: the drain itself flips isLoadingAll, then clears hasMore.
  const { isLoading: pagesLoading, isLoadingAll, hasMore, loadAll } = pages
  useEffect(() => {
    if (!showAll || pagesLoading || isLoadingAll || !hasMore) return
    void loadAll().catch(() => {
      setStatus('Could not load all words. Check your connection and try again.')
    })
  }, [showAll, pagesLoading, isLoadingAll, hasMore, loadAll])

  const category = scopeType === 'category' ? categories.find((c) => c.id === scopeId) : undefined
  const section = scopeType === 'section' ? sections.find((s) => s.id === scopeId) : undefined
  const parent = section ? categories.find((c) => c.id === section.categoryId) : undefined

  // The page is always the Library; the scope is explained below it. Showing
  // the section name here made the destination look like a different page.
  const title = 'Library'
  const description = section
    ? `Every word in ${section.name}${parent ? ` · ${parent.name}` : ''}.`
    : category
      ? `All words filed under ${category.name}.`
      : 'Your German vocabulary, organised your way.'

  const filtered = activeFilterCount(state.filters) > 0
  const inSection = scopeType === 'section' ? scopeId : undefined
  const inCategory = scopeType === 'category' ? scopeId : undefined
  const ids = useMemo(() => [...selected], [selected])
  /**
   * Sections every selected word already lives in: the pickers show them
   * disabled. Words outside the loaded list are treated as absent, so their
   * sections stay pickable.
   */
  const disabledSectionIds = useMemo(() => {
    if (!ids.length) return []
    const links = new Map(words.map((word) => [word.id, word.sectionIds] as const))
    return sections
      .filter((section) => ids.every((id) => links.get(id)?.includes(section.id)))
      .map((section) => section.id)
  }, [ids, words, sections])
  const { reset } = pages

  const cards = useWordCardActions({
    categories,
    sections,
    sectionId: inSection,
    categoryId: inCategory,
    onListChanged: reset,
    onRefresh: pages.refetch,
    onPatch: pages.patchWords,
    onRemove: pages.removeWords,
    notify: setStatus,
  })

  const run = useCallback(
    async (
      action: Parameters<typeof cards.run>[0],
      wordIds: string[],
      extra?: Record<string, unknown>,
    ) => {
      const done = await cards.run(action, wordIds, extra)
      if (
        done &&
        (action === 'deleteAll' || action === 'move' || action === 'copy' || action === 'smartDelete')
      ) {
        setSelected(new Set())
        setSelectMode(false)
      }
    },
    [cards],
  )

  const toggleSelect = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  // Everything is selected only when every loaded word is checked and no
  // further page exists — stable across Load more, unlike a bare count tie.
  const allSelected = ids.length > 0 && ids.length === words.length && !pages.hasMore

  /**
   * Select-all means the whole scope, not the visible page: remaining pages
   * load first, then every id is checked at once. The ids come from the
   * loadAll result itself — never from a render-time ref, which can still
   * hold the pre-load page when the await resolves (the "10 of 25" bug).
   * Bulk actions run chunked, so selections of any size work.
   */
  const selectAll = useCallback(async () => {
    if (allSelected) {
      setSelected(new Set())
      return
    }
    try {
      const result = await pages.loadAll()
      if (result.cancelled) return
      if (result.truncated) {
        setStatus('Selected the first 10,000 words — that is all select-all loads at once.')
      }
      setSelected(new Set(result.words.map((word) => word.id)))
    } catch {
      setStatus('Could not load all words. Check your connection and try again.')
    }
  }, [allSelected, pages])

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={
          showDuplicates ? (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setDuplicatesOpen(true)}
            >
              <Copy size={17} />
              Duplicates
            </button>
          ) : undefined
        }
      />

      {duplicatesOpen && (
        <DuplicateDialog
          open
          onOpenChange={setDuplicatesOpen}
          onChanged={() => {
            pages.reset()
            setSelected(new Set())
          }}
        />
      )}

      <ScopeRail
        categories={categories}
        sections={sections}
        activeCategoryId={scopeType === 'category' ? scopeId : section?.categoryId}
        activeSectionId={scopeType === 'section' ? scopeId : undefined}
        onSelectAll={() => dispatch(clearScope())}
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
        sectionIds={inSection ? [inSection] : []}
        sectionName={section?.name}
        categoryIds={inCategory ? [inCategory] : []}
        categoryName={category?.name}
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
        inSection={scopeType === 'section'}
        inCategory={scopeType === 'category'}
        onToggleSelect={toggleSelect}
        onAction={cards.onAction}
        onSetMain={cards.onSetMain}
      />

      <FilterSheet
        open={filterSheetOpen}
        filters={state.filters}
        onOpenChange={setFilterSheetOpen}
        onChange={(filters) => update({ filters })}
        onClear={clearFilters}
      />

      {cards.node}

      {!selectMode && (
        <LibraryFab
          hasWords={words.length > 0}
          onAddAi={() => setAiOpen(true)}
          onSelect={() => setSelectMode(true)}
        />
      )}

      {status && !selectMode && (
        <div
          role="status"
          className="fixed above-nav left-1/2 z-50 -translate-x-1/2 rounded-full border border-border bg-surface px-4 py-2 text-center text-sm font-semibold shadow-card"
        >
          {status}
        </div>
      )}

      {selectMode && (
        <SelectBar
          count={ids.length}
          total={words.length}
          allSelected={allSelected}
          selectingAll={pages.isLoadingAll}
          busy={cards.busy}
          status={status}
          categories={categories}
          sections={sections}
          currentSectionId={inSection}
          currentCategoryId={inCategory}
          disabledSectionIds={disabledSectionIds}
          onRun={(action) => void run(action, ids)}
          onMove={(sectionId) =>
            void run('move', ids, {
              targetSectionId: sectionId,
              currentSectionId: inSection,
              currentCategoryId: inCategory,
            })
          }
          onCopy={(sectionIds) => void run('copy', ids, { targetSectionIds: sectionIds })}
          onSmartDelete={() =>
            void run('smartDelete', ids, {
              currentSectionId: inSection,
              currentCategoryId: inCategory,
            })
          }
          onDelete={() => void run('deleteAll', ids)}
          onSelectAll={() => void selectAll()}
          onClear={() => {
            setSelected(new Set())
            setSelectMode(false)
          }}
        />
      )}
    </>
  )
}
