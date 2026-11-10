import { useRef, useState } from 'react'
import { FileArrowUp, LinkSimple, Spinner } from '@phosphor-icons/react'
import { CEFR_LEVELS, parseGutenbergRef } from '@wortschatz/shared'
import { SelectField, TextField } from '../../components/ui/FormField'
import { useAddGutenbergBookMutation, useImportBookMutation } from '../api/apiSlice'

function readTextFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(new Error('That file could not be read.'))
    reader.readAsText(file)
  })
}

interface AddBookPanelProps {
  onAdded: (bookKey: string, chapterIndex: number) => void
}

const LEVEL_OPTIONS = [
  { value: '', label: 'Kein Niveau' },
  ...CEFR_LEVELS.map((level) => ({ value: level, label: level })),
]

/**
 * Two ways in besides the catalogue: a Gutenberg id/URL, or a private `.txt`
 * upload. Both end on the shelf, so the reader only ever opens saved books.
 */
export function AddBookPanel({ onAdded }: AddBookPanelProps) {
  const [addGutenberg, gutenbergState] = useAddGutenbergBookMutation()
  const [importBook, importState] = useImportBookMutation()
  const [ref, setRef] = useState('')
  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [level, setLevel] = useState('')
  const [fileName, setFileName] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  async function addFromGutenberg(): Promise<void> {
    setError(null)
    const id = parseGutenbergRef(ref)
    if (!id) {
      setError('Gib eine Gutenberg-ID oder einen Link wie gutenberg.org/ebooks/22367 ein.')
      return
    }
    try {
      const answer = await addGutenberg({ ref }).unwrap()
      setRef('')
      onAdded(answer.book.bookKey, answer.book.progress?.chapterIndex ?? 0)
    } catch {
      setError('Das Buch konnte nicht geladen werden. Prüfe die ID und versuche es später noch einmal.')
    }
  }

  async function upload(): Promise<void> {
    setError(null)
    if (!title.trim()) {
      setError('Gib deinem Text zuerst einen Titel.')
      return
    }
    if (!text.trim()) {
      setError('Wähle zuerst eine .txt-Datei aus.')
      return
    }
    try {
      const answer = await importBook({
        title: title.trim(),
        author: author.trim(),
        level: level ? (level as (typeof CEFR_LEVELS)[number]) : null,
        text,
      }).unwrap()
      setTitle('')
      setAuthor('')
      setLevel('')
      setText('')
      setFileName(null)
      if (fileRef.current) fileRef.current.value = ''
      onAdded(answer.book.bookKey, 0)
    } catch {
      setError('Der Text konnte nicht importiert werden. Ist die Datei eine UTF-8-Textdatei?')
    }
  }

  const busy = gutenbergState.isLoading || importState.isLoading

  return (
    <section className="grid gap-3 md:grid-cols-2" aria-label="Buch hinzufügen">
      <div className="card space-y-3">
        <div>
          <p className="text-md font-bold">Von Projekt Gutenberg</p>
          <p className="mt-0.5 text-sm text-muted">
            Gemeinfreie deutsche Bücher, direkt in die Bibliothek geladen.
          </p>
        </div>
        <TextField
          label="ID oder Link"
          value={ref}
          onChange={setRef}
          placeholder="22367 oder /ebooks/22367"
        />
        <button
          type="button"
          className="btn btn-outline w-full"
          disabled={busy || !ref.trim()}
          onClick={() => void addFromGutenberg()}
        >
          {gutenbergState.isLoading ? <Spinner size={18} /> : <LinkSimple size={18} />}
          Hinzufügen
        </button>
      </div>

      <div className="card space-y-3">
        <div>
          <p className="text-md font-bold">Eigene .txt-Datei</p>
          <p className="mt-0.5 text-sm text-muted">
            Privat für dein Konto. Kapitel werden an Leerzeilen erkannt.
          </p>
        </div>
        <TextField label="Titel" value={title} onChange={setTitle} placeholder="Mein Lesetext" />
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Autor" value={author} onChange={setAuthor} placeholder="Optional" />
          <SelectField label="Niveau" value={level} onChange={setLevel} options={LEVEL_OPTIONS} />
        </div>
        <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-control border border-dashed border-border bg-surface-2 px-3 text-sm font-semibold text-muted hover:border-muted">
          <FileArrowUp size={18} />
          {fileName ?? 'Datei wählen'}
          <input
            ref={fileRef}
            type="file"
            accept=".txt,text/plain"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (!file) return
              setError(null)
              void readTextFile(file)
                .then((value) => {
                  setFileName(file.name)
                  setText(value)
                  if (!title) setTitle(file.name.replace(/\.txt$/i, ''))
                })
                .catch(() => setError('Die Datei konnte nicht gelesen werden.'))
            }}
          />
        </label>
        <button
          type="button"
          className="btn btn-outline w-full"
          disabled={busy || !title.trim() || !text.trim()}
          onClick={() => void upload()}
        >
          {importState.isLoading ? <Spinner size={18} /> : <FileArrowUp size={18} />}
          Importieren
        </button>
      </div>

      {error && (
        <p role="alert" className="field-error md:col-span-2">
          {error}
        </p>
      )}
    </section>
  )
}
