import { useState } from 'react'
import { ArrowCounterClockwise, BookmarkSimple, Trash } from '@phosphor-icons/react'
import type { SavedGrammar } from '@wortschatz/shared'
import { EmptyState } from '../../components/ui/EmptyState'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Spinner } from '../../components/ui/Spinner'
import { useDeleteGrammarMutation, useListGrammarQuery } from '../api/apiSlice'
import { GrammarResult } from './GrammarResult'

interface SavedGrammarTabProps {
  onReplay: (topic: string) => void
}

/**
 * The shelf for saved tutor answers: newest first, full explanation
 * (quiz included) rendered read-only in place, delete behind a confirm,
 * and one click to ask the tutor about the topic again.
 */
export function SavedGrammarTab({ onReplay }: SavedGrammarTabProps) {
  const { data, isLoading, isError, refetch } = useListGrammarQuery()
  const [deleteGrammar] = useDeleteGrammarMutation()
  const [openId, setOpenId] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const entries = data?.entries ?? []

  async function remove(): Promise<void> {
    if (!confirmId || deleting) return
    setDeleting(true)
    try {
      await deleteGrammar(confirmId).unwrap()
      if (openId === confirmId) setOpenId(null)
      setConfirmId(null)
    } finally {
      setDeleting(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-16" role="status" aria-label="Gespeicherte Erklärungen laden">
        <Spinner size={28} />
      </div>
    )
  }

  if (isError) {
    return (
      <div className="card">
        <p className="text-danger">Deine gespeicherten Erklärungen konnten nicht geladen werden.</p>
        <button type="button" className="btn btn-outline mt-3" onClick={() => refetch()}>
          Try again
        </button>
      </div>
    )
  }

  if (entries.length === 0) {
    return (
      <EmptyState icon={BookmarkSimple} title="Noch nichts gespeichert">
        Erkläre dir im Tab „Grammatik“ eine Grammatik und drücke „Erklärung speichern“ —
        dann findest du sie hier wieder, mit Test und allem.
      </EmptyState>
    )
  }

  return (
    <>
      <ul className="space-y-2" aria-label="Gespeicherte Erklärungen">
        {entries.map((entry: SavedGrammar) => {
          const expanded = entry.id === openId
          return (
            <li key={entry.id} className="card">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  aria-expanded={expanded}
                  onClick={() => setOpenId(expanded ? null : entry.id)}
                >
                  <span className="block truncate text-md font-bold">{entry.topic}</span>
                  <span className="muted-label mt-0.5 block">
                    {entry.explanation.level} · {new Date(entry.createdAt).toLocaleDateString('de-DE')}
                  </span>
                </button>
                <span className="chip bg-accent-soft text-accent-strong">
                  {entry.explanation.quiz.length} Fragen
                </span>
                <button
                  type="button"
                  className="btn btn-ghost px-3 py-1 text-sm"
                  aria-label={`Nochmal fragen: ${entry.topic}`}
                  title="Im Grammatik-Tab nochmal fragen"
                  onClick={() => onReplay(entry.topic)}
                >
                  <ArrowCounterClockwise size={16} />
                  Nochmal
                </button>
                <button
                  type="button"
                  className="icon-btn h-9 w-9"
                  aria-label={`Löschen: ${entry.topic}`}
                  onClick={() => setConfirmId(entry.id)}
                >
                  <Trash size={16} />
                </button>
              </div>

              {expanded && (
                <div className="mt-3 border-t border-border pt-3">
                  <GrammarResult
                    grammar={entry.explanation}
                    invalid={[]}
                    topic={entry.topic}
                    saving={false}
                    saved
                    onSave={() => {}}
                    onReset={() => setOpenId(null)}
                  />
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <ConfirmDialog
        open={confirmId !== null}
        title="Erklärung löschen?"
        description="Die gespeicherte Erklärung wird gelöscht. Das kann nicht rückgängig gemacht werden."
        confirmLabel="Löschen"
        busy={deleting}
        onOpenChange={(open) => {
          if (!open) setConfirmId(null)
        }}
        onConfirm={() => void remove()}
      />
    </>
  )
}
