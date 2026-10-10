import { useState } from 'react'
import { motion } from 'framer-motion'
import { CaretRight, PencilSimple, Trash } from '@phosphor-icons/react'
import type { Category, Section } from '@wortschatz/shared'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { AnimatedBar } from '../dashboard/AnimatedBar'
import type { CategoryProgress } from '../dashboard/dashboardStats'
import { useDeleteCategoryMutation, useUpdateCategoryMutation } from '../api/apiSlice'
import { ColorPicker } from './ColorPicker'
import { SectionList } from './SectionList'

interface CategoryCardProps {
  category: Category
  sections: Section[]
  progress?: CategoryProgress
}

/** One category: rename, recolour, delete, learning progress, plus its sections. */
export function CategoryCard({ category, sections, progress }: CategoryCardProps) {
  const [updateCategory] = useUpdateCategoryMutation()
  const [deleteCategory, deleteState] = useDeleteCategoryMutation()
  const [name, setName] = useState(category.name)
  const [color, setColor] = useState(category.color)
  const [expanded, setExpanded] = useState(false)
  const [colorOpen, setColorOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState(false)

  function commitName(): void {
    const trimmed = name.trim()
    if (!trimmed || trimmed === category.name) {
      setName(category.name)
      return
    }
    void updateCategory({ id: category.id, name: trimmed })
      .unwrap()
      .catch(() => setName(category.name))
  }

  function commitColor(next: typeof color): void {
    setColor(next)
    void updateCategory({ id: category.id, color: next })
      .unwrap()
      .catch(() => setColor(category.color))
  }

  return (
    <motion.section
      className="card"
      data-cat={category.color}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 140, damping: 20 }}
    >
      <header className="flex items-center gap-3">
        <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: 'var(--cat)' }} />
        <input
          className="min-h-9 min-w-0 flex-1 rounded-control border border-transparent bg-transparent px-2 text-md font-semibold hover:border-border focus:border-border focus:outline-none"
          value={name}
          maxLength={60}
          aria-label={`Category name`}
          onChange={(event) => setName(event.target.value)}
          onBlur={commitName}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commitName()
            if (event.key === 'Escape') setName(category.name)
          }}
        />
        <button
          type="button"
          className="icon-btn h-9 w-9"
          aria-label={`Edit colour of ${category.name}`}
          onClick={() => setColorOpen((open) => !open)}
          aria-expanded={colorOpen}
        >
          <PencilSimple size={16} />
        </button>
        <button
          type="button"
          className="icon-btn h-9 w-9"
          aria-label={`Delete ${category.name}`}
          onClick={() => setPendingDelete(true)}
        >
          <Trash size={16} />
        </button>
        <button
          type="button"
          className="icon-btn h-9 w-9"
          aria-label={`${expanded ? 'Hide' : 'Show'} sections of ${category.name}`}
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          <CaretRight
            size={16}
            className={expanded ? 'rotate-90 transition-transform' : 'transition-transform'}
          />
        </button>
      </header>

      {colorOpen && (
        <div className="mt-3 rounded-control border border-border bg-surface-2 p-3">
          <p className="muted-label">Colour</p>
          <ColorPicker value={color} onChange={commitColor} label={`Colour of ${category.name}`} />
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
        <div className="min-w-24 flex-1">
          <AnimatedBar value={progress?.pct ?? 0} label={`${category.name} learning progress`} />
        </div>
        <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-muted">
          {progress && progress.total > 0
            ? `${progress.known}/${progress.total} known`
            : 'No words yet'}
        </span>
      </div>

      {expanded && (
        <div className="mt-4 border-t border-border pt-4">
          <SectionList
            categoryId={category.id}
            sections={sections}
            progress={progress?.sections}
          />
        </div>
      )}

      <ConfirmDialog
        open={pendingDelete}
        title={`Delete ${category.name}?`}
        description="Its sections go away too; the words themselves stay in your library."
        confirmLabel="Delete"
        busy={deleteState.isLoading}
        onOpenChange={setPendingDelete}
        onConfirm={() => {
          setPendingDelete(false)
          void deleteCategory(category.id)
        }}
      />
    </motion.section>
  )
}
