import { useEffect, useMemo, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Copy, Spinner, Trash, X } from '@phosphor-icons/react'
import type { StoredWord } from '@wortschatz/shared'
import { useDeleteWordMutation } from '../api/apiSlice'
import { useWordPages } from './useWordPages'

interface DuplicateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Refresh the page behind the dialog after a delete. */
  onChanged?: () => void
}

interface DuplicateGroup {
  /** Diacritic-free lowercase lemma shared by every copy. */
  key: string
  lemma: string
  words: StoredWord[]
}

/** Stable reference so the page hook's callbacks never change identity. */
const ALL_WORDS: Record<string, never> = {}

function normalizeLemma(lemma: string): string {
  return lemma
    .trim()
    .toLocaleLowerCase('de')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function groupDuplicates(words: StoredWord[]): DuplicateGroup[] {
  const byKey = new Map<string, StoredWord[]>()
  for (const word of words) {
    const key = normalizeLemma(word.lemma)
    const bucket = byKey.get(key)
    if (bucket) bucket.push(word)
    else byKey.set(key, [word])
  }
  const groups: DuplicateGroup[] = []
  for (const [key, bucket] of byKey) {
    if (bucket.length < 2) continue
    // Oldest first: the first copy is the natural default to keep.
    bucket.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    groups.push({ key, lemma: bucket[0]!.lemma, words: bucket })
  }
  return groups.sort((a, b) => a.lemma.localeCompare(b.lemma, 'de'))
}

/**
 * Finds words that share a lemma (ignoring case and umlaut spelling) and lets
 * the reader keep one copy of each while deleting the rest. Deliberately
 * simple: no merging of meanings or links.
 */
export function DuplicateDialog({ open, onOpenChange, onChanged }: DuplicateDialogProps) {
  const pages = useWordPages(ALL_WORDS, 200)
  const { loadAll } = pages
  const [deleteWord] = useDeleteWordMutation()
  const [kept, setKept] = useState<Record<string, string>>({})
  const [clearing, setClearing] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setDone(null)
    setError(null)
    setKept({})
    void loadAll().catch(() => setError('Your words could not be loaded.'))
  }, [open, loadAll])

  const groups = useMemo(() => groupDuplicates(pages.words), [pages.words])

  useEffect(() => {
    setKept((prev) => {
      const next = { ...prev }
      let changed = false
      for (const group of groups) {
        const current = next[group.key]
        if (!group.words.some((word) => word.id === current)) {
          next[group.key] = group.words[0]!.id
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [groups])

  const removable = groups.flatMap((group) =>
    group.words.filter((word) => word.id !== kept[group.key]).map((word) => word.id),
  )

  async function removeDuplicates(): Promise<void> {
    if (clearing || removable.length === 0) return
    setClearing(true)
    setError(null)
    try {
      for (const id of removable) await deleteWord(id).unwrap()
      setDone(`Removed ${removable.length} duplicate${removable.length === 1 ? '' : 's'}.`)
      pages.removeWords(removable)
      onChanged?.()
    } catch {
      setError('Not every duplicate could be deleted. Check your connection and try again.')
    } finally {
      setClearing(false)
    }
  }

  const loading = pages.isLoading || pages.isLoadingAll

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[85vh] w-[min(560px,92vw)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-card border border-border bg-surface p-5 shadow-card focus:outline-none">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="flex items-center gap-2 text-lg font-bold">
                <Copy size={20} weight="bold" />
                Duplicate words
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-base text-muted">
                Words that share a lemma. Keep the copy you want, delete the rest.
              </Dialog.Description>
            </div>
            <Dialog.Close className="icon-btn h-9 w-9 shrink-0" aria-label="Close">
              <X size={17} />
            </Dialog.Close>
          </div>

          <div className="mt-4 min-h-0 flex-1 overflow-y-auto">
            {loading ? (
              <div className="flex justify-center py-10" role="status">
                <Spinner size={24} />
              </div>
            ) : groups.length === 0 ? (
              <p className="py-8 text-center text-base text-muted">
                No duplicates found. Every lemma is unique.
              </p>
            ) : (
              <ul className="space-y-3">
                {groups.map((group) => (
                  <li key={group.key} className="rounded-control border border-border p-3">
                    <p className="text-sm font-bold">
                      {group.lemma}{' '}
                      <span className="font-normal text-muted">· {group.words.length} copies</span>
                    </p>
                    <ul className="mt-2 space-y-1">
                      {group.words.map((word) => (
                        <li key={word.id} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`keep-${group.key}`}
                            className="h-4 w-4 accent-accent"
                            checked={kept[group.key] === word.id}
                            onChange={() =>
                              setKept((prev) => ({ ...prev, [group.key]: word.id }))
                            }
                            aria-label={`Keep the copy of ${word.lemma} from ${new Date(
                              word.createdAt,
                            ).toLocaleDateString()}`}
                          />
                          <span className="min-w-0 flex-1 truncate text-sm">
                            {word.type === 'noun' ? `${word.details.article} ` : ''}
                            {word.lemma}
                            <span className="text-muted">
                              {' '}
                              · {word.type} · {new Date(word.createdAt).toLocaleDateString()}
                            </span>
                          </span>
                          <span className="shrink-0 text-xs text-muted">
                            {kept[group.key] === word.id ? 'Keep' : 'Delete'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {error && (
            <p role="alert" className="field-error mt-3">
              {error}
            </p>
          )}
          {done && (
            <p role="status" className="mt-3 text-sm font-semibold text-success">
              {done}
            </p>
          )}

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Dialog.Close className="btn btn-outline">Close</Dialog.Close>
            <button
              type="button"
              className="btn btn-danger"
              disabled={clearing || removable.length === 0 || loading}
              onClick={() => void removeDuplicates()}
            >
              {clearing ? <Spinner size={16} /> : <Trash size={16} />}
              Delete {removable.length} duplicate{removable.length === 1 ? '' : 's'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
