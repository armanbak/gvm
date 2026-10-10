import { useEffect, useRef, useState } from 'react'
import { motion, Reorder, useDragControls, useReducedMotion, type Transition } from 'framer-motion'
import { DotsSixVertical, PencilSimple, Plus, Trash } from '@phosphor-icons/react'
import type { Section } from '@wortschatz/shared'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { TextField } from '../../components/ui/FormField'
import { AnimatedBar } from '../dashboard/AnimatedBar'
import type { SectionProgress } from '../dashboard/dashboardStats'
import {
  useCreateSectionMutation,
  useDeleteSectionMutation,
  useReorderSectionsMutation,
  useUpdateSectionMutation,
} from '../api/apiSlice'

interface SectionListProps {
  categoryId: string
  sections: Section[]
  progress?: SectionProgress[]
}

function byPosition(a: Section, b: Section): number {
  return a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
}

interface RowProps {
  section: Section
  stat: SectionProgress | undefined
  editing: boolean
  draftName: string
  reduceMotion: boolean
  onDraftChange: (value: string) => void
  onEditStart: () => void
  onRename: () => void
  onEditCancel: () => void
  onDelete: () => void
  onDragStart: () => void
  onDragEnd: () => void
}

/** One row: drag handle, rename, delete, plus its progress. */
function SectionRow({
  section,
  stat,
  editing,
  draftName,
  reduceMotion,
  onDraftChange,
  onEditStart,
  onRename,
  onEditCancel,
  onDelete,
  onDragStart,
  onDragEnd,
}: RowProps) {
  const controls = useDragControls()
  const spring: Transition = reduceMotion
    ? { duration: 0 }
    : { type: 'spring', stiffness: 400, damping: 35 }

  return (
    <Reorder.Item
      value={section}
      layout
      dragListener={false}
      dragControls={controls}
      initial={false}
      transition={spring}
      whileDrag={{ scale: 1.02, boxShadow: '0 8px 24px rgb(0 0 0 / 0.15)', zIndex: 10 }}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className="rounded-control border border-border bg-surface-2 px-3 py-2"
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="icon-btn h-9 w-9 shrink-0 cursor-grab touch-none text-muted active:cursor-grabbing"
          aria-label={`Drag to reorder ${section.name}`}
          onPointerDown={(event) => controls.start(event)}
        >
          <DotsSixVertical size={18} weight="bold" />
        </button>
        {editing ? (
          <input
            className="field min-h-9 min-w-0 flex-1 py-1.5"
            autoFocus
            value={draftName}
            maxLength={80}
            aria-label={`Rename ${section.name}`}
            onChange={(event) => onDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onRename()
              if (event.key === 'Escape') onEditCancel()
            }}
            onBlur={onRename}
          />
        ) : (
          <span className="min-w-0 flex-1 truncate text-md">{section.name}</span>
        )}
        <button
          type="button"
          className="icon-btn h-9 w-9 shrink-0"
          aria-label={`Rename ${section.name}`}
          onClick={onEditStart}
        >
          <PencilSimple size={16} />
        </button>
        <button
          type="button"
          className="icon-btn h-9 w-9 shrink-0"
          aria-label={`Delete ${section.name}`}
          onClick={onDelete}
        >
          <Trash size={16} />
        </button>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <div className="min-w-24 flex-1">
          <AnimatedBar value={stat?.pct ?? 0} label={`${section.name} learning progress`} />
        </div>
        <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-muted">
          {stat && stat.total > 0 ? `${stat.known}/${stat.total} known` : 'No words yet'}
        </span>
      </div>
    </Reorder.Item>
  )
}

/** Sections of one category: reorder by dragging the grip, rename inline, delete. */
export function SectionList({ categoryId, sections, progress }: SectionListProps) {
  const [createSection, createState] = useCreateSectionMutation()
  const [updateSection] = useUpdateSectionMutation()
  const [deleteSection, deleteState] = useDeleteSectionMutation()
  const [reorderSections] = useReorderSectionsMutation()
  const reduceMotion = useReducedMotion()
  const [name, setName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Section | null>(null)
  const [orderError, setOrderError] = useState(false)
  const progressBySection = new Map((progress ?? []).map((entry) => [entry.section.id, entry]))

  // Local order for instant drag feedback: resyncs whenever the server list
  // (ids, names or positions) changes underneath it.
  const [order, setOrder] = useState<Section[]>(() => [...sections].sort(byPosition))
  // Last order the server confirmed: drags update `order` live and commit
  // once on drop, so the API sees one reorder per gesture, not per frame.
  const committedRef = useRef<string | null>(null)
  const orderRef = useRef(order)
  function applyOrder(next: Section[]): void {
    orderRef.current = next
    setOrder(next)
  }
  const serverKey = sections
    .map((section) => `${section.id}:${section.sortOrder}:${section.name}`)
    .join('|')
  const lastServerKey = useRef(serverKey)
  useEffect(() => {
    if (lastServerKey.current !== serverKey) {
      lastServerKey.current = serverKey
      committedRef.current = null
      applyOrder([...sections].sort(byPosition))
    }
  }, [serverKey, sections])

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

  /**
   * Optimistic reorder: the list moves instantly (animated by Reorder's
   * layout springs) and rolls back if the server rejects the new order.
   */
  function commit(next: Section[]): void {
    const previous = orderRef.current
    const ids = next.map((section) => section.id).join()
    committedRef.current = ids
    applyOrder(next)
    setOrderError(false)
    void reorderSections({ categoryId, sectionIds: next.map((section) => section.id) })
      .unwrap()
      .catch(() => {
        committedRef.current = null
        applyOrder(previous)
        setOrderError(true)
      })
  }

  function handleDragEnd(): void {
    const current = orderRef.current
    const ids = current.map((section) => section.id).join()
    if (committedRef.current !== ids) commit(current)
  }

  return (
    <div className="space-y-3">
      {sections.length === 0 && (
        <p className="text-base text-muted">No sections yet. Add the first one below.</p>
      )}

      {order.length > 0 && (
        <Reorder.Group
          axis="y"
          values={order}
          onReorder={applyOrder}
          className="space-y-2"
          aria-label="Sections. Drag the grip to reorder."
        >
          {order.map((section) => (
            <SectionRow
              key={section.id}
              section={section}
              stat={progressBySection.get(section.id)}
              editing={editingId === section.id}
              draftName={draftName}
              reduceMotion={reduceMotion ?? false}
              onDraftChange={setDraftName}
              onEditStart={() => {
                setEditingId(section.id)
                setDraftName(section.name)
              }}
              onRename={() => void rename(section)}
              onEditCancel={() => setEditingId(null)}
              onDelete={() => setPendingDelete(section)}
              onDragStart={() => {
                committedRef.current = orderRef.current.map((s) => s.id).join()
              }}
              onDragEnd={handleDragEnd}
            />
          ))}
        </Reorder.Group>
      )}

      {orderError && (
        <p role="alert" className="text-sm text-danger">
          The new order could not be saved. Try again.
        </p>
      )}

      <motion.div layout className="flex gap-2">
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
      </motion.div>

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
