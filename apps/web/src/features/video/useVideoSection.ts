import { useCallback, useState } from 'react'
import {
  useCreateSectionMutation,
  useCreateVideoGroupMutation,
  useListLibraryQuery,
  useListSectionsQuery,
} from '../api/apiSlice'

export interface VideoDestination {
  sectionId: string
  sectionName: string
  groupId: string
}

/** Which library shelf a save belongs to; nulls mean "figure it out". */
export interface VideoShelf {
  groupId: string | null
  categoryId: string | null
  title: string
}

/**
 * Resolves where words learned from a video are filed: the video's group
 * when known, otherwise an auto-created "My Videos" group — then a section
 * named after the video inside that group's category (created on first use).
 */
export function useVideoSection() {
  const { data: library } = useListLibraryQuery()
  const { data: sectionData } = useListSectionsQuery()
  const [createGroup] = useCreateVideoGroupMutation()
  const [createSection] = useCreateSectionMutation()
  const [resolving, setResolving] = useState(false)

  const resolveVideoSection = useCallback(
    async (shelf: VideoShelf): Promise<VideoDestination | null> => {
      setResolving(true)
      try {
        let groupId = shelf.groupId
        let categoryId = shelf.categoryId
        if (!groupId || !categoryId) {
          const mine = library?.groups.find((group) => group.name.toLowerCase() === 'my videos')
          if (mine) {
            groupId = mine.id
            categoryId = mine.categoryId
          } else {
            const created = await createGroup({ name: 'My Videos' }).unwrap()
            groupId = created.group.id
            categoryId = created.group.categoryId
          }
        }
        const clean = shelf.title.trim().slice(0, 60) || 'Video words'
        const sections = sectionData?.sections ?? []
        const found = sections.find(
          (section) =>
            section.categoryId === categoryId &&
            section.name.toLowerCase() === clean.toLowerCase(),
        )
        if (found) return { sectionId: found.id, sectionName: found.name, groupId }
        const created = await createSection({ categoryId, name: clean }).unwrap()
        return { sectionId: created.section.id, sectionName: created.section.name, groupId }
      } catch {
        return null
      } finally {
        setResolving(false)
      }
    },
    [library, sectionData, createGroup, createSection],
  )

  return { resolveVideoSection, resolving }
}
