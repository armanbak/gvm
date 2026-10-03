import {
  Books,
  Flask,
  GearSix,
  GraduationCap,
  ListChecks,
  Question,
  type IconProps,
} from '@phosphor-icons/react'
import type { ComponentType } from 'react'

export interface NavItem {
  to: string
  label: string
  icon: ComponentType<IconProps>
  end?: boolean
}

/** The six primary destinations, shared by the sidebar and the bottom bar. */
export const NAV_ITEMS: NavItem[] = [
  { to: '/library', label: 'Library', icon: Books },
  { to: '/learn', label: 'Learn', icon: GraduationCap },
  { to: '/quiz', label: 'Quiz', icon: Question },
  { to: '/verbs', label: 'Verbs', icon: ListChecks },
  { to: '/lab', label: 'Lab', icon: Flask },
  { to: '/settings', label: 'Settings', icon: GearSix },
]
