import { useState } from 'react'
import { PencilSimple, Plus, Trash } from '@phosphor-icons/react'
import type { Section } from '@wortschatz/shared'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { TextField } from '../../components/ui/FormField'
import { AnimatedBar } from '../dashboard/AnimatedBar'
import type { SectionProgress } from '../dashboard/dashboardStats'
import {
  useCreateSectionMutation,
  useDeleteSectionMutation,
  useUpdateSectionMutation,
} from '../api/apiSlice'

interface SectionListProps {
  categoryId: string
  sections: Section[]
  progress?: SectionProgress[]
}

/** Sections of one category: add, rename inline, delete behind a confirmation. */
export function SectionList({ categoryId, sections, progress }: SectionListProps) {
  const [createSection, createState] = useCreateSectionMutation()
  const [updateSection] = useUpdateSectionMutation()
  const [deleteSection, deleteState] = useDeleteSectionMutation()
  const [name, setName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Section | null>(null)
  const progressBySection = new Map((progress ?? []).map((entry) => [entry.section.id, entry]))

  async function add(): Promise<void> {
    const trimmed = name.trim()
    if (!trimmed) return
    try {
      await createSection({ categoryId, name: trimmed }).unwrap()
      setName('')
    } catch {
      /* the field keeps the value so it can be retried */
    }
  }

  async function rename(section: Section): Promise<void> {
    const trimmed = draftName.trim()
    setEditingId(null)
    if (!trimmed || trimmed === section.name) return
    await updateSection({ id: section.id, name: trimmed }).unwrap()
  }

  return (
    <div className="space-y-3">
      {sections.length === 0 && (
        <p className="text-base text-muted">No sections yet. Add the first one below.</p>
      )}

      <ul className="space-y-2">
        {sections.map((section) => {
          const stat = progressBySection.get(section.id)
          return (
            <li
              key={section.id}
              className="rounded-control border border-border bg-surface-2 px-3 py-2"
            >
              <div className="flex items-center gap-2">
                {editingId === section.id ? (
                  <>
                    <input
                      className="field min-h-9 flex-1 py-1.5"
                      autoFocus
                      value={draftName}
                      maxLength={80}
                      aria-label={`Rename ${section.name}`}
                      onChange={(event) => setDraftName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void rename(section)
                        if (event.key === 'Escape') setEditingId(null)
                      }}
                      onBlur={() => void rename(section)}
                    />
                  </>
                ) : (
                  <span className="min-w-0 flex-1 truncate text-md">{section.name}</span>
                )}
                <button
                  type="button"
                  className="icon-btn h-9 w-9"
                  aria-label={`Rename ${section.name}`}
                  onClick={() => {
                    setEditingId(section.id)
                    setDraftName(section.name)
                  }}
                >
                  <PencilSimple size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn h-9 w-9"
                  aria-label={`Delete ${section.name}`}
                  onClick={() => setPendingDelete(section)}
                >
                  <Trash size={16} />
                </button>
              </div>
              {stat && stat.total > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <div className="min-w-24 flex-1">
                    <AnimatedBar value={stat.pct} label={`${section.name} learning progress`} />
                  </div>
                  <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-muted">
                    {stat.known}/{stat.total} known · {stat.learning} learning
                  </span>
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <div className="flex gap-2">
        <TextField
          label="New section"
          value={name}
          maxLength={80}
          placeholder="e.g. At the station"
          onChange={setName}
        />
        <button
          type="button"
          className="btn btn-outline mt-6 shrink-0"
          disabled={!name.trim() || createState.isLoading}
          onClick={() => void add()}
        >
          <Plus size={18} weight="bold" />
          Add
        </button>
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete ${pendingDelete?.name ?? ''}?`}
        description="The section goes away; the words inside it stay in your library."
        confirmLabel="Delete"
        busy={deleteState.isLoading}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        onConfirm={() => {
          const section = pendingDelete
          setPendingDelete(null)
          if (section) void deleteSection(section.id)
        }}
      />
    </div>
  )
}
