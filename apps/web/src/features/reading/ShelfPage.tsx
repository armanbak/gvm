import { useMemo, useState } from 'react'
import {
  BookOpen,
  Books,
  ClockCounterClockwise,
  Plus,
  Trash,
} from '@phosphor-icons/react'
import type { CatalogBook, ShelfBook } from '@wortschatz/shared'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { Spinner } from '../../components/ui/Spinner'
import {
  useAddGutenbergBookMutation,
  useGetBookCatalogQuery,
  useListBooksQuery,
  useRemoveBookMutation,
} from '../api/apiSlice'
import { AddBookPanel } from './AddBookPanel'
import { formatCount, progressPercent } from './readingUtils'

interface ShelfPageProps {
  onOpen: (bookKey: string, chapterIndex: number) => void
}

function progressLabel(book: ShelfBook): string {
  const percent = progressPercent({ chapterCount: book.chapterCount, progress: book.progress })
  if (percent > 0) return `${percent}% gelesen`
  return book.lastOpenedAt ? 'Angefangen' : 'Neu'
}

function Cover({ book }: { book: ShelfBook }) {
  return (
    <div className="relative flex h-28 w-20 shrink-0 items-center justify-center overflow-hidden rounded-control bg-surface-2">
      <BookOpen size={28} className="absolute text-muted" />
      {book.coverUrl && (
        <img
          src={book.coverUrl}
          alt=""
          loading="lazy"
          className="relative z-10 h-full w-full object-cover"
          onError={(event) => {
            event.currentTarget.style.display = 'none'
          }}
        />
      )}
    </div>
  )
}

function ShelfCard({
  book,
  onOpen,
  onRemove,
}: {
  book: ShelfBook
  onOpen: () => void
  onRemove: () => void
}) {
  const percent = progressPercent({ chapterCount: book.chapterCount, progress: book.progress })
  return (
    <li className="card flex gap-3">
      <button type="button" className="flex min-w-0 flex-1 gap-3 text-left" onClick={onOpen}>
        <Cover book={book} />
        <span className="min-w-0 flex-1">
          <span className="block text-md font-bold leading-snug">{book.title}</span>
          <span className="mt-0.5 block text-sm text-muted">{book.author || 'Unbekannt'}</span>
          <span className="mt-2 flex flex-wrap gap-1">
            {book.level && (
              <span className="chip bg-accent-soft text-accent-strong">{book.level}</span>
            )}
            {book.source === 'upload' && (
              <span className="chip border border-border text-muted">Eigener Text</span>
            )}
            <span className="chip border border-border text-muted">{progressLabel(book)}</span>
          </span>
          <span className="mt-2 block text-xs text-muted">
            {book.chapterCount} Kapitel · {formatCount(book.wordCount)} Wörter
          </span>
          <span className="mt-2 block h-1 overflow-hidden rounded-full bg-surface-2">
            <span
              className="block h-full rounded-full bg-accent-strong"
              style={{ width: `${percent}%` }}
            />
          </span>
        </span>
      </button>
      <button
        type="button"
        className="icon-btn h-9 w-9 self-start"
        aria-label={`${book.title} entfernen`}
        title="Vom Regal entfernen"
        onClick={onRemove}
      >
        <Trash size={16} />
      </button>
    </li>
  )
}

function CatalogueCard({
  book,
  onAdd,
  adding,
  shelf,
  onOpen,
}: {
  book: CatalogBook
  onAdd: () => void
  adding: boolean
  shelf: ShelfBook | undefined
  onOpen: () => void
}) {
  return (
    <li className="card flex gap-3">
      <div className="relative flex h-28 w-20 shrink-0 items-center justify-center overflow-hidden rounded-control bg-surface-2">
        <BookOpen size={26} className="absolute text-muted" />
        <img
          src={book.coverUrl}
          alt=""
          loading="lazy"
          className="relative z-10 h-full w-full object-cover"
          onError={(event) => {
            event.currentTarget.style.display = 'none'
          }}
        />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-md font-bold leading-snug">{book.title}</p>
        <p className="mt-0.5 text-sm text-muted">{book.author}</p>
        <p className="mt-1 line-clamp-2 text-sm text-muted">{book.description}</p>
        <div className="mt-2 flex flex-wrap gap-1">
          <span className="chip bg-accent-soft text-accent-strong">{book.level}</span>
          {book.tags.map((tag) => (
            <span key={tag} className="chip border border-border text-muted">
              {tag}
            </span>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-outline mt-3 w-full py-2"
          disabled={adding}
          onClick={shelf ? onOpen : onAdd}
        >
          {adding ? <Spinner size={16} /> : shelf ? <BookOpen size={16} /> : <Plus size={16} />}
          {shelf ? 'Weiterlesen' : 'Hinzufügen'}
          {shelf?.progress && shelf.progress.chapterIndex > 0
            ? ` · Kapitel ${shelf.progress.chapterIndex + 1}`
            : ''}
        </button>
      </div>
    </li>
  )
}

/** The Read home: the user's shelf first, then the curated catalogue. */
export function ShelfPage({ onOpen }: ShelfPageProps) {
  const shelf = useListBooksQuery(undefined, { refetchOnMountOrArgChange: true })
  const catalogue = useGetBookCatalogQuery()
  const [removeBook] = useRemoveBookMutation()
  const [addGutenberg, addState] = useAddGutenbergBookMutation()
  const [addingKey, setAddingKey] = useState<string | null>(null)
  const [addError, setAddError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<ShelfBook | null>(null)
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)

  const shelfByKey = useMemo(
    () => new Map((shelf.data?.books ?? []).map((book) => [book.bookKey, book])),
    [shelf.data],
  )

  async function addCatalog(book: CatalogBook): Promise<void> {
    setAddingKey(book.bookKey)
    setAddError(null)
    try {
      const answer = await addGutenberg({ ref: String(book.gutenbergId) }).unwrap()
      onOpen(answer.book.bookKey, answer.book.progress?.chapterIndex ?? 0)
    } catch {
      setAddError('Das Buch konnte nicht geladen werden. Versuch es später noch einmal.')
    } finally {
      setAddingKey(null)
    }
  }

  async function remove(): Promise<void> {
    if (!confirm || removing) return
    setRemoving(true)
    setRemoveError(null)
    try {
      await removeBook(confirm.bookKey).unwrap()
      setConfirm(null)
    } catch {
      setRemoveError('Das Buch konnte nicht entfernt werden. Versuch es noch einmal.')
    } finally {
      setRemoving(false)
    }
  }

  const continueReading = shelf.data?.books.find((book) => book.lastOpenedAt) ?? null

  return (
    <>
      <PageHeader
        title="Read"
        description="Gemeinfreie deutsche Bücher lesen, markieren und auf Persisch übersetzen."
        actions={
          <button
            type="button"
            className="btn btn-primary"
            aria-expanded={addOpen}
            onClick={() => setAddOpen((open) => !open)}
          >
            <Plus size={18} weight="bold" />
            Buch hinzufügen
          </button>
        }
      />

      {removeError && (
        <p role="alert" className="field-error mb-3">
          {removeError}
        </p>
      )}

      {addOpen && (
        <div className="mb-4">
          <AddBookPanel
            onAdded={(bookKey, chapterIndex) => {
              setAddOpen(false)
              onOpen(bookKey, chapterIndex)
            }}
          />
        </div>
      )}

      {continueReading && (
        <button
          type="button"
          className="card mb-4 flex w-full items-center gap-3 text-left"
          onClick={() => onOpen(continueReading.bookKey, continueReading.progress?.chapterIndex ?? 0)}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-strong">
            <ClockCounterClockwise size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="muted-label">Weiterlesen</span>
            <span className="block truncate text-md font-bold">{continueReading.title}</span>
            <span className="block text-sm text-muted">
              {continueReading.progress
                ? `Kapitel ${continueReading.progress.chapterIndex + 1} von ${continueReading.chapterCount}`
                : 'Noch nicht geöffnet'}
            </span>
          </span>
          <BookOpen size={20} className="text-accent-strong" />
        </button>
      )}

      <section className="mb-6" aria-labelledby="my-books-heading">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="my-books-heading" className="text-lg font-bold">
            Mein Regal
          </h2>
          {shelf.data && (
            <span className="muted-label">{shelf.data.books.length} Bücher</span>
          )}
        </div>

        {shelf.isLoading && (
          <div className="flex justify-center py-10" role="status" aria-label="Regal wird geladen">
            <Spinner size={26} />
          </div>
        )}
        {shelf.isError && (
          <div className="card">
            <p className="text-danger">Dein Regal konnte nicht geladen werden.</p>
            <button type="button" className="btn btn-outline mt-3" onClick={() => shelf.refetch()}>
              Noch einmal
            </button>
          </div>
        )}
        {shelf.data && shelf.data.books.length === 0 && (
          <EmptyState icon={Books} title="Noch kein Buch im Regal">
            Nimm dir ein Buch aus dem Katalog unten oder lade eigene Texte hoch. Dein Lesefortschritt
            und deine Markierungen werden gespeichert.
          </EmptyState>
        )}
        {shelf.data && shelf.data.books.length > 0 && (
          <ul className="grid gap-2 md:grid-cols-2">
            {shelf.data.books.map((book) => (
              <ShelfCard
                key={book.bookKey}
                book={book}
                onOpen={() => onOpen(book.bookKey, book.progress?.chapterIndex ?? 0)}
                onRemove={() => setConfirm(book)}
              />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="catalogue-heading">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="catalogue-heading" className="text-lg font-bold">
            Katalog
          </h2>
          <span className="muted-label">Projekt Gutenberg · gemeinfrei</span>
        </div>

        {catalogue.isLoading && (
          <div className="flex justify-center py-10" role="status" aria-label="Katalog wird geladen">
            <Spinner size={26} />
          </div>
        )}
        {catalogue.isError && (
          <div className="card">
            <p className="text-danger">Der Katalog konnte nicht geladen werden.</p>
            <button type="button" className="btn btn-outline mt-3" onClick={() => catalogue.refetch()}>
              Noch einmal
            </button>
          </div>
        )}
        {addError && (
          <p role="alert" className="field-error mb-2">
            {addError}
          </p>
        )}
        <ul className="grid gap-2 md:grid-cols-2">
          {(catalogue.data?.books ?? []).map((book) => {
            const onShelf = shelfByKey.get(book.bookKey)
            return (
              <CatalogueCard
                key={book.bookKey}
                book={book}
                shelf={onShelf}
                adding={addState.isLoading && addingKey === book.bookKey}
                onAdd={() => void addCatalog(book)}
                onOpen={() => onOpen(book.bookKey, onShelf?.progress?.chapterIndex ?? 0)}
              />
            )
          })}
        </ul>
      </section>

      <ConfirmDialog
        open={confirm !== null}
        title="Buch entfernen?"
        description={
          confirm
            ? `„${confirm.title}“ verschwindet aus deinem Regal, zusammen mit Lesefortschritt und Markierungen.`
            : ''
        }
        confirmLabel="Entfernen"
        busy={removing}
        onOpenChange={(open) => {
          if (!open) setConfirm(null)
        }}
        onConfirm={() => void remove()}
      />
    </>
  )
}
