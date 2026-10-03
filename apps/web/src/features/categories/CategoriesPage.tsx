import { useState } from 'react'
import { Plus, WarningCircle } from '@phosphor-icons/react'
import type { CategoryColor } from '@wortschatz/shared'
import { PageHeader } from '../../components/ui/PageHeader'
import { TextField } from '../../components/ui/FormField'
import {
  useCreateCategoryMutation,
  useListCategoriesQuery,
  useListSectionsQuery,
} from '../api/apiSlice'
import { useDashboardStats } from '../dashboard/useDashboardStats'
import { CategoryCard } from './CategoryCard'
import { ColorPicker } from './ColorPicker'

/** Manage categories and their sections. */
export default function CategoriesPage() {
  const { data: categoryData, isLoading, isError, refetch } = useListCategoriesQuery()
  const { data: sectionData } = useListSectionsQuery()
  const categories = categoryData?.categories
  const sections = sectionData?.sections
  const dashboard = useDashboardStats()
  const progressByCategory = new Map(
    (dashboard.stats?.categories ?? []).map((entry) => [entry.category.id, entry]),
  )
  const [createCategory, createState] = useCreateCategoryMutation()

  const [name, setName] = useState('')
  const [color, setColor] = useState<CategoryColor>('indigo')

  async function addCategory(): Promise<void> {
    const trimmed = name.trim()
    if (!trimmed) return
    try {
      await createCategory({ name: trimmed, color }).unwrap()
      setName('')
    } catch {
      /* keep the typed name so it can be retried */
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 md:px-6">
      <PageHeader
        title="Categories"
        description="Categories and their sections keep your library browsable."
      />

      <section className="card mt-6">
        <p className="muted-label">New category</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1">
            <TextField
              label="Name"
              value={name}
              maxLength={60}
              placeholder="e.g. Travel"
              onChange={setName}
            />
          </div>
          <button
            type="button"
            className="btn btn-outline shrink-0"
            disabled={!name.trim() || createState.isLoading}
            onClick={() => void addCategory()}
          >
            <Plus size={18} weight="bold" />
            Add category
          </button>
        </div>
        <div className="mt-4">
          <p className="muted-label">Colour</p>
          <ColorPicker value={color} onChange={setColor} label="Colour of the new category" />
        </div>
        {createState.isError && (
          <p className="field-error mt-3 flex items-center gap-2">
            <WarningCircle size={16} />
            That category could not be saved. Try again.
          </p>
        )}
      </section>

      <div className="mt-6 space-y-4">
        {isLoading && <p className="text-muted">Loading categories…</p>}
        {isError && (
          <div className="card">
            <p className="text-danger">Your categories could not be loaded.</p>
            <button type="button" className="btn btn-outline mt-3" onClick={() => void refetch()}>
              Try again
            </button>
          </div>
        )}
        {!isLoading && !isError && categories?.length === 0 && (
          <p className="text-muted">You have no categories yet. Add one above.</p>
        )}
        {categories?.map((category) => (
          <CategoryCard
            key={category.id}
            category={category}
            sections={sections?.filter((section) => section.categoryId === category.id) ?? []}
            progress={progressByCategory.get(category.id)}
          />
        ))}
      </div>
    </div>
  )
}
