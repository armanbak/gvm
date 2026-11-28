import {
  BookOpen,
  Books,
  ChalkboardTeacher,
  Flask,
  Folders,
  GraduationCap,
  MonitorPlay,
  TrayArrowDown,
  type IconProps,
} from '@phosphor-icons/react'
import type { NavItemId } from '@wortschatz/shared'
import type { ComponentType } from 'react'

export interface NavItem {
  /** Stable preference id; the route and label may change. */
  id: NavItemId
  to: string
  label: string
  icon: ComponentType<IconProps>
  end?: boolean
}

/** The primary destinations, shared by the sidebar and the bottom bar. */
export const NAV_ITEMS: NavItem[] = [
  { id: 'library', to: '/library', label: 'Library', icon: Books },
  { id: 'read', to: '/read', label: 'Read', icon: BookOpen },
  { id: 'learn', to: '/learn', label: 'Learn', icon: GraduationCap },
  { id: 'watch', to: '/watch', label: 'Watch', icon: MonitorPlay },
  { id: 'lab', to: '/lab', label: 'Lab', icon: Flask },
  { id: 'review', to: '/review', label: 'Text Check', icon: ChalkboardTeacher, end: true },
  { id: 'categories', to: '/categories', label: 'Categories', icon: Folders },
  { id: 'import', to: '/import', label: 'Import', icon: TrayArrowDown },
]

export const NAV_ITEM_BY_ID = new Map<NavItemId, NavItem>(NAV_ITEMS.map((item) => [item.id, item]))

/** Destination ids this client renders; shared settings also carry other clients' ids. */
export const NAV_ITEM_ID_SET: ReadonlySet<NavItemId> = new Set(NAV_ITEMS.map((item) => item.id))

/**
 * Applies the saved order and hides the chosen destinations. Unknown ids are
 * ignored defensively; destinations missing from an old saved order keep their
 * default position at the end instead of disappearing.
 */
export function navItemsFor(order: readonly NavItemId[], hidden: readonly NavItemId[]): NavItem[] {
  const hiddenSet = new Set(hidden)
  const seen = new Set<NavItemId>()
  const items: NavItem[] = []
  for (const id of order) {
    const item = NAV_ITEM_BY_ID.get(id)
    if (!item || seen.has(id)) continue
    seen.add(id)
    items.push(item)
  }
  for (const item of NAV_ITEMS) {
    if (!seen.has(item.id)) items.push(item)
  }
  return items.filter((item) => !hiddenSet.has(item.id))
}
