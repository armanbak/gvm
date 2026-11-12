import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  BookmarkSimple,
  CaretLeft,
  CaretRight,
  Highlighter,
  ListBullets,
  ListPlus,
  MagnifyingGlass,
  NotePencil,
  Sparkle,
  TextT,
  Trash,
  X,
} from '@phosphor-icons/react'
import {
  HIGHLIGHT_COLORS,
  MAX_TRANSLATION_TEXT_CHARS,
  splitParagraphs,
  type BookHighlight,
  type BookSearchHit,
  type HighlightColor,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { Spinner } from '../../components/ui/Spinner'
import { AiDialog } from '../ai/AiDialog'
import { offsetWithin } from '../selection/highlights'
import {
  useAddBookHighlightMutation,
  useDeleteBookHighlightMutation,
  useGetBookChapterQuery,
  useGetBookQuery,
  useLazySearchBookQuery,
  useSaveBookProgressMutation,
  useTranslateTextMutation,
  useUpdateBookHighlightMutation,
} from '../api/apiSlice'
import {
  HIGHLIGHT_BACKGROUNDS,
  loadReaderPrefs,
  progressPercent,
  saveReaderPrefs,
  segmentParagraph,
  type ReaderPrefs,
} from './readingUtils'
import {
  addReaderQueue,
  clearReaderQueue,
  loadReaderQueue,
  removeReaderQueue,
} from './readerQueue'

interface BookReaderPageProps {
  bookKey: string
  chapterIndex: number | null
  onNavigate: (chapterIndex: number) => void
  onBack: () => void
}

interface PickedSelection {
  text: string
  paragraphIndex: number
  start: number
  end: number
  rect: { left: number; top: number; bottom: number; width: number }
}

const COLOR_LABELS: Record<HighlightColor, string> = {
  yellow: 'Gelb',
  green: 'Grün',
  blue: 'Blau',
  pink: 'Rosa',
  purple: 'Violett',
  teal: 'Türkis',
}

function clampPosition(
  rect: PickedSelection['rect'],
  width: number,
  height: number,
): { left: number; top: number } {
  const edge = 8
  const left = Math.min(
    Math.max(rect.left + rect.width / 2 - width / 2, edge),
    Math.max(window.innerWidth - width - edge, edge),
  )
  const above = rect.top - height - edge
  return { left, top: above >= edge ? above : rect.bottom + edge }
}

function readPickedSelection(): PickedSelection | null {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  const elementOf = (node: Node): HTMLElement | null =>
    node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : (node.parentElement ?? null)
  const start = elementOf(range.startContainer)?.closest<HTMLElement>('[data-book-paragraph]')
  const end = elementOf(range.endContainer)?.closest<HTMLElement>('[data-book-paragraph]')
  if (!start || start !== end) return null
  const text = selection.toString().replace(/\s+/g, ' ').trim()
  if (!text || text.length > MAX_TRANSLATION_TEXT_CHARS) return null
  const measured =
    typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : null
  if (measured && measured.width === 0 && measured.height === 0) return null
  const box = measured ?? { left: 0, top: 0, bottom: 0, width: 0 }
  const paragraphIndex = Number(start.dataset['paragraphIndex'])
  if (!Number.isInteger(paragraphIndex)) return null
  const startOffset = offsetWithin(start, range.startContainer, range.startOffset)
  const endOffset = offsetWithin(start, range.endContainer, range.endOffset)
  if (endOffset <= startOffset) return null
  return {
    text,
    paragraphIndex,
    start: startOffset,
    end: endOffset,
    rect: { left: box.left, top: box.top, bottom: box.bottom, width: box.width },
  }
}

/**
 * The full-screen reader: one cached chapter at a time, typography that stays
 * on the device, server-synced resume points and highlights, and in-place
 * Persian translation of any selected passage.
 */
export function BookReaderPage({ bookKey, chapterIndex, onNavigate, onBack }: BookReaderPageProps) {
  const defaultColor = useAppSelector((state) => state.settings.highlightColor)
  const detail = useGetBookQuery(bookKey)
  const book = detail.data?.book
  const chapterCount = detail.data?.chapters.length ?? 0
  const index =
    chapterIndex !== null && Number.isInteger(chapterIndex) && chapterIndex >= 0
      ? Math.min(chapterIndex, Math.max(chapterCount - 1, 0))
      : (book?.progress?.chapterIndex ?? 0)
  const chapterQuery = useGetBookChapterQuery(
    { bookKey, index },
    { skip: !detail.data || chapterCount === 0 },
  )
  const chapter = chapterQuery.data?.chapter ?? null

  const [saveProgress] = useSaveBookProgressMutation()
  const [addHighlight] = useAddBookHighlightMutation()
  const [updateHighlight] = useUpdateBookHighlightMutation()
  const [deleteHighlight] = useDeleteBookHighlightMutation()
  const [translate, translateState] = useTranslateTextMutation()
  const [searchBook, searchState] = useLazySearchBookQuery()

  const [prefs, setPrefs] = useState<ReaderPrefs>(() => loadReaderPrefs())
  const [panel, setPanel] = useState<'toc' | 'notes' | null>(null)
  const [prefsOpen, setPrefsOpen] = useState(false)
  const [picked, setPicked] = useState<PickedSelection | null>(null)
  const [toolbarPos, setToolbarPos] = useState<{ left: number; top: number } | null>(null)
  const [translation, setTranslation] = useState<{ text: string; note: string | null } | null>(null)
  const [translateError, setTranslateError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [hits, setHits] = useState<BookSearchHit[] | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [noteDraft, setNoteDraft] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [scrollRatio, setScrollRatio] = useState(0)
  const [queue, setQueue] = useState<string[]>(() => loadReaderQueue())
  const [queueOpen, setQueueOpen] = useState(false)
  const [aiSeed, setAiSeed] = useState<string | null>(null)
  const [aiFromQueue, setAiFromQueue] = useState(false)
  const articleRef = useRef<HTMLElement>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const openedChapter = useRef<string | null>(null)
  const lastRatio = useRef(0)

  const paragraphs = useMemo(() => (chapter ? splitParagraphs(chapter.text) : []), [chapter])
  const highlights = detail.data?.highlights ?? []
  const chapterHighlights = highlights.filter((highlight) => highlight.chapterIndex === index)

  useEffect(() => saveReaderPrefs(prefs), [prefs])

  // A URL without a chapter opens where the reader stopped last time.
  useEffect(() => {
    if (chapterIndex !== null || !book) return
    if (book.progress && book.progress.chapterIndex > 0) onNavigate(book.progress.chapterIndex)
  }, [chapterIndex, book, onNavigate])

  // Remember the chapter the reader opens into, before progress refetches can
  // make a later chapter look like the saved one.
  const firstChapter = useRef<number | null>(null)
  useEffect(() => {
    if (chapter && firstChapter.current === null) firstChapter.current = index
  }, [chapter, index])

  // Restore the saved scroll position once, for the chapter the reader opens
  // into. Later chapter changes start at the top even after progress refetches.
  const restored = useRef<string | null>(null)
  useEffect(() => {
    const saved = detail.data?.book.progress
    if (!chapter || !saved || saved.chapterIndex !== index || saved.scrollRatio <= 0.02) return
    if (firstChapter.current !== index) return
    const key = `${bookKey}:${index}`
    if (restored.current === key) return
    restored.current = key
    const timer = setTimeout(() => {
      const article = articleRef.current
      if (!article) return
      const height = article.getBoundingClientRect().height
      window.scrollTo({ top: height * saved.scrollRatio })
    }, 60)
    return () => clearTimeout(timer)
  }, [bookKey, chapter, detail.data?.book.progress, index])

  // Chapter changes start at the top; resume within a chapter is the scroll ratio.
  useEffect(() => {
    window.scrollTo({ top: 0 })
    setPicked(null)
    setTranslation(null)
    setTranslateError(null)
    setPanel(null)
    lastRatio.current = 0
    setScrollRatio(0)
  }, [index])

  // Opening a chapter is itself progress, even if the reader never scrolls.
  // Only once per visit: a background refetch must not reset the reader's place.
  useEffect(() => {
    if (!chapter) return
    const openedKey = `${bookKey}:${index}`
    if (openedChapter.current === openedKey) return
    openedChapter.current = openedKey
    const saved = detail.data?.book.progress
    const ratio = saved?.chapterIndex === index ? saved.scrollRatio : 0
    void saveProgress({ bookKey, chapterIndex: index, paragraphIndex: 0, scrollRatio: ratio })
  }, [bookKey, chapter, detail.data?.book.progress, index, saveProgress])

  useEffect(() => {
    function onScroll(): void {
      if (!articleRef.current || !chapter) return
      const rect = articleRef.current.getBoundingClientRect()
      const total = Math.max(rect.height - window.innerHeight, 1)
      const ratio = Math.min(1, Math.max(0, -rect.top / total))
      lastRatio.current = Number(ratio.toFixed(3))
      setScrollRatio((current) => (Math.abs(current - ratio) >= 0.01 ? ratio : current))
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => {
        void saveProgress({
          bookKey,
          chapterIndex: index,
          paragraphIndex: 0,
          scrollRatio: lastRatio.current,
        })
      }, 1200)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [bookKey, chapter, index, saveProgress])

  useEffect(() => {
    function onSelection(): void {
      const next = readPickedSelection()
      setPicked(next)
      if (!next) {
        setToolbarPos(null)
        return
      }
      setTranslation(null)
      setTranslateError(null)
      setToolbarPos(clampPosition(next.rect, Math.min(300, window.innerWidth - 16), 48))
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    const debounced = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(onSelection, 120)
    }
    const onContextMenu = (event: MouseEvent) => {
      const target = event.target
      if (target instanceof Element && target.closest('[data-book-paragraph]')) {
        event.preventDefault()
      }
    }
    document.addEventListener('selectionchange', debounced)
    document.addEventListener('pointerup', onSelection)
    document.addEventListener('touchend', onSelection)
    document.addEventListener('contextmenu', onContextMenu)
    return () => {
      if (timer) clearTimeout(timer)
      document.removeEventListener('selectionchange', debounced)
      document.removeEventListener('pointerup', onSelection)
      document.removeEventListener('touchend', onSelection)
      document.removeEventListener('contextmenu', onContextMenu)
    }
  }, [])

  async function runTranslation(): Promise<void> {
    if (!picked) return
    setTranslateError(null)
    setTranslation(null)
    try {
      const answer = await translate({ text: picked.text }).unwrap()
      setTranslation({ text: answer.translation.translation, note: answer.translation.note })
    } catch {
      setTranslateError('Die Übersetzung hat nicht geklappt. Versuch es noch einmal.')
    }
  }

  async function highlight(color: HighlightColor): Promise<void> {
    if (!picked) return
    setNotice(null)
    try {
      await addHighlight({
        bookKey,
        chapterIndex: index,
        paragraphIndex: picked.paragraphIndex,
        start: picked.start,
        end: picked.end,
        text: picked.text,
        color,
      }).unwrap()
      window.getSelection()?.removeAllRanges()
      setPicked(null)
      setPanel('notes')
    } catch {
      setNotice('Der Marker konnte nicht gespeichert werden.')
    }
  }

  async function saveNote(highlight: BookHighlight): Promise<void> {
    try {
      await updateHighlight({ id: highlight.id, note: noteDraft.trim() || null }).unwrap()
      setEditing(null)
      setNoteDraft('')
    } catch {
      setNotice('Die Notiz konnte nicht gespeichert werden.')
    }
  }

  async function removeHighlight(id: string): Promise<void> {
    try {
      await deleteHighlight(id).unwrap()
      if (editing === id) setEditing(null)
    } catch {
      setNotice('Der Marker konnte nicht gelöscht werden.')
    }
  }

  async function runSearch(): Promise<void> {
    const query = search.trim()
    if (query.length < 2) return
    try {
      const answer = await searchBook({ bookKey, q: query }).unwrap()
      setHits(answer.hits)
    } catch {
      setNotice('Die Suche konnte nicht ausgeführt werden.')
    }
  }

  function queueSelection(): void {
    if (!picked) return
    setQueue(addReaderQueue(picked.text))
    setNotice(`„${picked.text}“ ist in der Leseliste.`)
    window.getSelection()?.removeAllRanges()
    setPicked(null)
    setToolbarPos(null)
  }

  if (detail.isLoading) {
    return (
      <div className="flex justify-center py-16" role="status" aria-label="Buch wird geladen">
        <Spinner size={28} />
      </div>
    )
  }

  if (detail.isError || !book) {
    return (
      <div className="card">
        <p className="text-danger">Dieses Buch konnte nicht geladen werden.</p>
        <button type="button" className="btn btn-outline mt-3" onClick={onBack}>
          Zur Bibliothek
        </button>
      </div>
    )
  }

  const percent = progressPercent({
    chapterCount: book.chapterCount,
    progress: { chapterIndex: index, scrollRatio },
  })
  const canPrev = index > 0
  const canNext = index + 1 < Math.max(chapterCount, 1)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-ghost px-3" onClick={onBack}>
          <ArrowLeft size={18} />
          Bibliothek
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-md font-bold">{book.title}</p>
          <p className="truncate text-sm text-muted">
            {book.author || 'Unbekannt'} · {percent}% gelesen
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="icon-btn relative h-9 w-9"
            aria-label={`Leseliste (${queue.length})`}
            aria-pressed={queueOpen}
            onClick={() => setQueueOpen((open) => !open)}
          >
            <ListPlus size={18} />
            {queue.length > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-strong px-1 text-[10px] font-bold text-white">
                {queue.length > 9 ? '9+' : queue.length}
              </span>
            )}
          </button>
          <button
            type="button"
            className="icon-btn h-9 w-9"
            aria-label="Inhaltsverzeichnis"
            aria-pressed={panel === 'toc'}
            onClick={() => setPanel(panel === 'toc' ? null : 'toc')}
          >
            <ListBullets size={18} />
          </button>
          <button
            type="button"
            className="icon-btn h-9 w-9"
            aria-label="Markierungen"
            aria-pressed={panel === 'notes'}
            onClick={() => setPanel(panel === 'notes' ? null : 'notes')}
          >
            <BookmarkSimple size={18} weight={chapterHighlights.length ? 'fill' : 'regular'} />
          </button>
          <button
            type="button"
            className="icon-btn h-9 w-9"
            aria-label="Schrift einstellen"
            aria-pressed={prefsOpen}
            onClick={() => setPrefsOpen((open) => !open)}
          >
            <TextT size={18} />
          </button>
        </div>
      </div>

      <div className="h-1 overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full rounded-full bg-accent-strong transition-[width]"
          style={{ width: `${percent}%` }}
        />
      </div>

      {queueOpen && (
        <div className="card space-y-2" aria-labelledby="reader-queue-heading">
          <div className="flex items-center justify-between gap-2">
            <h2 id="reader-queue-heading" className="text-lg font-bold">
              Leseliste
            </h2>
            <span className="muted-label">{queue.length} gesammelt</span>
          </div>
          {queue.length === 0 ? (
            <p className="text-base text-muted">
              Markiere beim Lesen ein Wort oder einen Satz und tippe auf „Merken“. Die Sammlung
              wartet hier, bis du sie in die Wortliste übernimmst.
            </p>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {queue.map((entry) => (
                  <li key={entry} className="flex items-center gap-2 py-1.5">
                    <span className="min-w-0 flex-1 break-words">{entry}</span>
                    <button
                      type="button"
                      className="icon-btn h-8 w-8"
                      aria-label={`${entry} entfernen`}
                      onClick={() => setQueue(removeReaderQueue(entry))}
                    >
                      <X size={15} />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setAiFromQueue(true)
                    setAiSeed(queue.join('\n'))
                  }}
                >
                  <Sparkle size={16} weight="bold" />
                  Alle mit KI ausarbeiten
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    clearReaderQueue()
                    setQueue([])
                  }}
                >
                  <Trash size={16} />
                  Leeren
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {prefsOpen && (
        <div className="card grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold">
            Schriftgröße · {prefs.fontSize}px
            <input
              type="range"
              min={15}
              max={30}
              value={prefs.fontSize}
              className="mt-2 w-full accent-[var(--accent-strong)]"
              onChange={(event) =>
                setPrefs((current) => ({ ...current, fontSize: Number(event.target.value) }))
              }
            />
          </label>
          <label className="block text-sm font-semibold">
            Zeilenabstand · {prefs.lineHeight.toFixed(2)}
            <input
              type="range"
              min={1.4}
              max={2.2}
              step={0.05}
              value={prefs.lineHeight}
              className="mt-2 w-full accent-[var(--accent-strong)]"
              onChange={(event) =>
                setPrefs((current) => ({ ...current, lineHeight: Number(event.target.value) }))
              }
            />
          </label>
          <div className="flex items-center gap-2">
            <span className="muted-label">Schrift</span>
            <button
              type="button"
              className={`chip border ${prefs.fontFamily === 'serif' ? 'border-accent-strong bg-accent-soft' : 'border-border'}`}
              onClick={() => setPrefs((current) => ({ ...current, fontFamily: 'serif' }))}
            >
              Serif
            </button>
            <button
              type="button"
              className={`chip border ${prefs.fontFamily === 'sans' ? 'border-accent-strong bg-accent-soft' : 'border-border'}`}
              onClick={() => setPrefs((current) => ({ ...current, fontFamily: 'sans' }))}
            >
              Sans
            </button>
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={prefs.justify}
              onChange={(event) =>
                setPrefs((current) => ({ ...current, justify: event.target.checked }))
              }
            />
            Blocksatz
          </label>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-3">
          <div className="card">
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                void runSearch()
              }}
            >
              <input
                type="search"
                className="field"
                value={search}
                placeholder="Im ganzen Buch suchen …"
                onChange={(event) => setSearch(event.target.value)}
              />
              <button
                type="submit"
                className="btn btn-outline px-3"
                disabled={search.trim().length < 2 || searchState.isFetching}
                aria-label="Suchen"
              >
                {searchState.isFetching ? <Spinner size={18} /> : <MagnifyingGlass size={18} />}
              </button>
            </form>
            {hits && (
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="muted-label">{hits.length} Treffer</p>
                  <button
                    type="button"
                    className="btn btn-ghost px-2 py-0 text-sm"
                    onClick={() => setHits(null)}
                  >
                    <X size={16} /> Schließen
                  </button>
                </div>
                {hits.length === 0 && (
                  <p className="text-sm text-muted">Keine Stelle gefunden.</p>
                )}
                <ul className="space-y-1">
                  {hits.map((hit) => (
                    <li key={`${hit.chapterIndex}-${hit.offset}`}>
                      <button
                        type="button"
                        className="w-full rounded-control px-2 py-1.5 text-left text-sm hover:bg-surface-2"
                        onClick={() => onNavigate(hit.chapterIndex)}
                      >
                        <span className="font-semibold">{hit.chapterTitle}</span>
                        <span className="mt-0.5 block text-muted">{hit.snippet}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {chapterQuery.isLoading && (
            <div className="card flex justify-center py-16" role="status" aria-label="Kapitel wird geladen">
              <Spinner size={28} />
            </div>
          )}
          {chapterQuery.isError && (
            <div className="card">
              <p className="text-danger">Dieses Kapitel konnte nicht geladen werden.</p>
              <button
                type="button"
                className="btn btn-outline mt-3"
                onClick={() => void chapterQuery.refetch()}
              >
                Noch einmal
              </button>
            </div>
          )}

          {chapter && (
            <article
              ref={articleRef}
              className="card"
              style={{
                fontFamily:
                  prefs.fontFamily === 'serif'
                    ? 'Georgia, "Times New Roman", serif'
                    : 'var(--font-content)',
                fontSize: `${prefs.fontSize}px`,
                lineHeight: prefs.lineHeight,
                textAlign: prefs.justify ? 'justify' : 'left',
                hyphens: 'auto',
              }}
            >
              <header className="mb-4 border-b border-border pb-3">
                <p className="muted-label">
                  Kapitel {index + 1} von {chapterCount}
                </p>
                <h2 className="mt-1 text-xl font-bold">{chapter.title}</h2>
              </header>
              {paragraphs.map((paragraph, paragraphIndex) => (
                <p
                  key={paragraphIndex}
                  data-book-paragraph
                  data-paragraph-index={paragraphIndex}
                  className="mb-4 last:mb-0"
                >
                  {segmentParagraph(
                    paragraph,
                    chapterHighlights.filter(
                      (highlight) => highlight.paragraphIndex === paragraphIndex,
                    ),
                  ).map((segment, position) =>
                    segment.highlight ? (
                      <mark
                        key={position}
                        title={segment.highlight.note ?? undefined}
                        className="cursor-pointer rounded-sm text-inherit"
                        style={{
                          backgroundColor: HIGHLIGHT_BACKGROUNDS[segment.highlight.color],
                        }}
                        onClick={() => {
                          setPanel('notes')
                          setEditing(segment.highlight!.id)
                          setNoteDraft(segment.highlight!.note ?? '')
                        }}
                      >
                        {segment.text}
                      </mark>
                    ) : (
                      <span key={position}>{segment.text}</span>
                    ),
                  )}
                </p>
              ))}

              <div className="mt-6 flex items-center justify-between gap-2 border-t border-border pt-4">
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={!canPrev}
                  onClick={() => onNavigate(index - 1)}
                >
                  <CaretLeft size={18} />
                  Zurück
                </button>
                <span className="muted-label">
                  {index + 1} / {Math.max(chapterCount, 1)}
                </span>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={!canNext}
                  onClick={() => onNavigate(index + 1)}
                >
                  Weiter
                  <CaretRight size={18} />
                </button>
              </div>
            </article>
          )}
        </div>

        <aside className="space-y-3">
          {(panel === 'toc' || panel === 'notes') && (
            <div className="card">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-md font-bold">
                  {panel === 'toc' ? 'Kapitel' : `Markierungen (${chapterHighlights.length})`}
                </p>
                <button
                  type="button"
                  className="btn btn-ghost h-8 px-2"
                  aria-label="Panel schließen"
                  onClick={() => setPanel(null)}
                >
                  <X size={16} />
                </button>
              </div>

              {panel === 'toc' && (
                <ol className="max-h-[60vh] space-y-0.5 overflow-y-auto">
                  {(detail.data?.chapters ?? []).map((entry) => (
                    <li key={entry.index}>
                      <button
                        type="button"
                        className={`w-full rounded-control px-2 py-1.5 text-left text-sm ${
                          entry.index === index
                            ? 'bg-accent-soft font-semibold text-accent-strong'
                            : 'hover:bg-surface-2'
                        }`}
                        onClick={() => onNavigate(entry.index)}
                      >
                        <span className="block truncate">
                          {entry.index + 1}. {entry.title}
                        </span>
                        <span className="text-xs text-muted">
                          {entry.wordCount.toLocaleString('de-DE')} Wörter
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}

              {panel === 'notes' && (
                <div className="max-h-[60vh] space-y-2 overflow-y-auto">
                  {chapterHighlights.length === 0 && (
                    <p className="text-sm text-muted">
                      Markiere eine Stelle im Text und tippe auf eine Farbe.
                    </p>
                  )}
                  {chapterHighlights.map((highlight) => (
                    <div key={highlight.id} className="rounded-control border border-border p-2">
                      <p className="text-sm">
                        <span
                          className="mr-1 inline-block h-2.5 w-2.5 rounded-full align-middle"
                          style={{ backgroundColor: HIGHLIGHT_BACKGROUNDS[highlight.color] }}
                        />
                        {highlight.text}
                      </p>
                      {editing === highlight.id ? (
                        <div className="mt-2 space-y-1">
                          <textarea
                            className="field min-h-[70px] text-sm"
                            value={noteDraft}
                            maxLength={2000}
                            placeholder="Notiz zu dieser Stelle …"
                            onChange={(event) => setNoteDraft(event.target.value)}
                          />
                          <div className="flex gap-1">
                            <button
                              type="button"
                              className="btn btn-primary h-8 px-2 text-sm"
                              onClick={() => void saveNote(highlight)}
                            >
                              Speichern
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost h-8 px-2 text-sm"
                              onClick={() => setEditing(null)}
                            >
                              Abbrechen
                            </button>
                          </div>
                        </div>
                      ) : (
                        highlight.note && (
                          <p className="mt-1 whitespace-pre-wrap text-sm text-muted">
                            {highlight.note}
                          </p>
                        )
                      )}
                      <div className="mt-1 flex items-center gap-1">
                        <button
                          type="button"
                          className="btn btn-ghost h-8 px-2 text-sm"
                          onClick={() => {
                            setEditing(highlight.id)
                            setNoteDraft(highlight.note ?? '')
                          }}
                        >
                          <NotePencil size={14} /> Notiz
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost h-8 px-2 text-sm text-danger"
                          aria-label="Markierung löschen"
                          onClick={() => void removeHighlight(highlight.id)}
                        >
                          <Trash size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {panel === null && (
            <div className="card space-y-2 text-sm text-muted">
              <p className="text-md font-bold text-text">Lesen &amp; verstehen</p>
              <p>Text markieren, um ihn auf Persisch zu übersetzen oder zu markieren.</p>
              <p>Die Leseposition wird automatisch gespeichert.</p>
              <p>
                {book.chapterCount} Kapitel · {book.wordCount.toLocaleString('de-DE')} Wörter
              </p>
            </div>
          )}
        </aside>
      </div>

      {notice && (
        <p role="alert" className="field-error">
          {notice}
        </p>
      )}

      {picked && toolbarPos && (
        <div
          data-book-toolbar
          className="fixed z-[45] flex max-w-[calc(100vw-16px)] flex-wrap items-center gap-1 rounded-control border border-border bg-surface p-1 shadow-card"
          style={{ left: toolbarPos.left, top: toolbarPos.top }}
          role="toolbar"
          aria-label="Textauswahl"
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
        >
          <button
            type="button"
            className="btn btn-primary px-3 text-sm"
            disabled={translateState.isLoading}
            onClick={() => void runTranslation()}
          >
            <Sparkle size={16} weight="bold" /> FA
          </button>
          <button
            type="button"
            className="btn btn-outline px-3 text-sm"
            onClick={queueSelection}
            title="Zur Leseliste"
          >
            <ListPlus size={16} weight="bold" /> Merken
          </button>
          <button
            type="button"
            className="btn btn-outline px-3 text-sm"
            onClick={() => {
              setAiFromQueue(false)
              setAiSeed(picked.text)
              window.getSelection()?.removeAllRanges()
              setPicked(null)
              setToolbarPos(null)
            }}
            title="In die Wortliste"
          >
            <BookmarkSimple size={16} weight="bold" /> Wortliste
          </button>
          {HIGHLIGHT_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              className="h-7 w-7 rounded-full border border-border"
              style={{ backgroundColor: HIGHLIGHT_BACKGROUNDS[color] }}
              aria-label={`${COLOR_LABELS[color]} markieren`}
              title={COLOR_LABELS[color]}
              onClick={() => void highlight(color)}
            >
              {color === defaultColor && <Highlighter size={13} className="mx-auto" />}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-ghost h-8 px-2"
            aria-label="Auswahl schließen"
            onClick={() => {
              window.getSelection()?.removeAllRanges()
              setPicked(null)
              setToolbarPos(null)
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {(picked && (translation || translateState.isLoading || translateError)) && (
        <div
          data-book-toolbar
          className="above-nav fixed left-3 right-3 z-[46] mx-auto max-h-[60vh] max-w-lg overflow-y-auto rounded-card border border-border bg-surface p-3 shadow-card"
        >
          <div className="mb-1 flex items-center justify-between gap-2">
            <p className="muted-label">Persisch</p>
            <button
              type="button"
              className="btn btn-ghost h-8 px-2"
              aria-label="Übersetzung schließen"
              onClick={() => {
                setTranslation(null)
                setTranslateError(null)
              }}
            >
              <X size={16} />
            </button>
          </div>
          {translateState.isLoading && (
            <div className="flex items-center gap-2 py-2 text-sm text-muted">
              <Spinner size={18} /> Wird übersetzt …
            </div>
          )}
          {translateError && <p className="text-sm text-danger">{translateError}</p>}
          {translation && (
            <>
              <p className="fa text-text">{translation.text}</p>
              {translation.note && (
                <p className="fa mt-2 border-t border-border pt-2 text-sm text-muted">
                  {translation.note}
                </p>
              )}
            </>
          )}
        </div>
      )}
      <AiDialog
        open={aiSeed !== null}
        onOpenChange={(open) => {
          if (!open) setAiSeed(null)
        }}
        mode="save"
        initial={aiSeed ?? ''}
        onSaved={() => {
          if (!aiFromQueue) return
          clearReaderQueue()
          setQueue([])
          setAiFromQueue(false)
        }}
        saveLabel="In die Wortliste speichern"
      />
    </div>
  )
}
