import type { ReactNode } from 'react'

interface PageHeaderProps {
  title: string
  description?: string
  actions?: ReactNode
  /** On a phone the actions take their own full row instead of the title's. */
  actionsFull?: boolean
}

/** Consistent page title block: 28px heading, optional muted line, trailing actions. */
export function PageHeader({ title, description, actions, actionsFull }: PageHeaderProps) {
  return (
    <header className="page-header mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <span
          aria-hidden="true"
          className="page-accent mb-2.5 block h-1 w-10 rounded-full bg-gradient-to-r from-accent to-accent/20"
        />
        <h1 className="text-2xl font-bold tracking-[-0.03em]">{title}</h1>
        {description && <p className="mt-1 max-w-[60ch] text-base text-muted">{description}</p>}
      </div>
      {actions && (
        <div
          className={[
            'flex flex-wrap items-center gap-2',
            actionsFull ? 'w-full min-w-0 md:w-auto md:shrink-0' : 'shrink-0',
          ].join(' ')}
        >
          {actions}
        </div>
      )}
    </header>
  )
}
