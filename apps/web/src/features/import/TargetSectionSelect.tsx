import { useState } from 'react'
import type { ImportTarget } from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { SelectField } from '../../components/ui/FormField'
import { useListCategoriesQuery, useListSectionsQuery } from '../api/apiSlice'

/**
 * Where an import should land, defaulting to the section the learner last
 * browsed (the persisted global scope). The choice is explicit and changeable;
 * "Library only" keeps the old behaviour of filing nowhere in particular.
 */
export function useTargetSection(): {
  targetSectionId: string
  setTargetSectionId: (id: string) => void
  target: ImportTarget | undefined
} {
  const scope = useAppSelector((state) => state.scope)
  const { data: sectionData } = useListSectionsQuery()
  const sections = sectionData?.sections ?? []
  const scoped = scope?.scope === 'section' ? (scope.id ?? '') : ''
  const validScoped = sections.some((section) => section.id === scoped) ? scoped : ''
  const [picked, setPicked] = useState<string | null>(null)
  // A picked value wins; otherwise the browsed section applies while it exists.
  const targetSectionId = picked ?? validScoped
  const valid =
    sections.some((section) => section.id === targetSectionId) ? targetSectionId : ''
  return {
    targetSectionId: valid,
    setTargetSectionId: setPicked,
    target: valid ? { sectionId: valid } : undefined,
  }
}

/** Destination picker for an import: one section, or just the library. */
export function TargetSectionSelect({
  value,
  onChange,
}: {
  value: string
  onChange: (sectionId: string) => void
}) {
  const { data: categoryData } = useListCategoriesQuery()
  const { data: sectionData } = useListSectionsQuery()
  const categories = categoryData?.categories ?? []
  const sections = sectionData?.sections ?? []
  if (sections.length === 0) return null
  const byCategory = new Map(categories.map((category) => [category.id, category.name]))
  return (
    <SelectField
      label="File into section"
      value={value}
      onChange={onChange}
      options={[
        { value: '', label: 'Library only' },
        ...sections.map((section) => ({
          value: section.id,
          label: `${byCategory.get(section.categoryId) ?? ''} / ${section.name}`,
        })),
      ]}
    />
  )
}
