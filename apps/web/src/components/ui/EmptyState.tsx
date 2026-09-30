import { type IconProps } from '@phosphor-icons/react'
import type { ComponentType, ReactNode } from 'react'

interface EmptyStateProps {
  icon: ComponentType<IconProps>
  title: string
  children?: ReactNode
}

/** Friendly empty state used by every list before its first item exists. */
export function EmptyState({ icon: Icon, title, children }: EmptyStateProps) {
  return (
    <div className="card flex flex-col items-center gap-3 py-10 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-muted">
        <Icon size={28} />
      </span>
      <p className="text-md font-semibold">{title}</p>
      {children && <div className="max-w-sm text-base text-muted">{children}</div>}
    </div>
  )
}
