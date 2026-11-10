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
import type { ComponentType } from 'react'

export interface NavItem {
  to: string
  label: string
  icon: ComponentType<IconProps>
  end?: boolean
}

/** The primary destinations, shared by the sidebar and the bottom bar. */
export const NAV_ITEMS: NavItem[] = [
  { to: '/library', label: 'Library', icon: Books },
  { to: '/read', label: 'Read', icon: BookOpen },
  { to: '/learn', label: 'Learn', icon: GraduationCap },
  { to: '/watch', label: 'Watch', icon: MonitorPlay },
  { to: '/lab', label: 'Lab', icon: Flask },
  { to: '/review', label: 'Text Check', icon: ChalkboardTeacher, end: true },
  { to: '/categories', label: 'Categories', icon: Folders },
  { to: '/import', label: 'Import', icon: TrayArrowDown },
]
