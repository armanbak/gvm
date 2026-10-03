import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { CheckSquare, Square, X } from '@phosphor-icons/react'
import type { Category, Section } from '@wortschatz/shared'

interface SectionPickerProps {
  open: boolean
  categories: Category[]
  sections: Section[]
  onOpenChange: (open: boolean) => void
  /** Single-pick (move): fires at once and the caller closes. Unset in multi mode. */
  onPick?: (sectionId: string) => void
  /** Multi-pick (copy): fires from the footer confirm, empty when unset. */
  onPickMultiple?: (sectionIds: string[]) => void
  /** Sections to hide, e.g. the one the words already sit in. */
  excludeSectionIds?: string[]
  /** Sections the words already live in: shown disabled with a hint. */
  disabledSectionIds?: string[]
  /** Hint next to a disabled section, e.g. why it cannot be picked. */
  disabledHint?: string
  /** Move and copy share the list; only the heading changes. */
  title?: string
  confirmLabel?: string
}

/** Lets a move or copy choose its destination; sections are grouped by category. */
export function SectionPicker({
  open,
  categories,
  sections,
  onOpenChange,
  onPick,
  onPickMultiple,
  excludeSectionIds = [],
  disabledSectionIds = [],
  disabledHint = 'Already here',
  title = 'Move to section',
  confirmLabel = 'Copy',
}: SectionPickerProps) {
  const multi = onPickMultiple !== undefined
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const visible = sections.filter((section) => !excludeSectionIds.includes(section.id))

  function toggle(id: string): void {
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function close(open: boolean): void {
    if (!open) setPicked(new Set())
    onOpenChange(open)
  }

  return (
    <Dialog.Root open={open} onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Content className="sheet fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] w-full overflow-y-auto rounded-t-2xl border border-border bg-surface p-5 shadow-card focus:outline-none md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:w-[min(520px,92vw)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-card">
          <div className="mb-4 flex items-center justify-between gap-3">
            <Dialog.Title className="text-lg font-bold">{title}</Dialog.Title>
            <Dialog.Close className="icon-btn" aria-label="Close">
              <X size={20} />
            </Dialog.Close>
          </div>

          <div className="space-y-4">
            {visible.length === 0 && (
              <p className="text-base text-muted">
                {sections.length === 0
                  ? 'You have no sections yet. Create one from a category first.'
                  : 'There is no other section to pick.'}
              </p>
            )}

            {categories.map((category) => {
              const owned = visible.filter((section) => section.categoryId === category.id)
              if (owned.length === 0) return null
              return (
                <section key={category.id} className="space-y-1">
                  <h3 className="muted-label flex items-center gap-2">
                    <span
                      data-cat={category.color}
                      aria-hidden="true"
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: 'var(--cat)' }}
                    />
                    {category.name}
                  </h3>
                  <ul className="space-y-1">
                    {owned.map((section) => {
                      const disabled = disabledSectionIds.includes(section.id)
                      return multi ? (
                        <li key={section.id}>
                          <button
                            type="button"
                            aria-pressed={picked.has(section.id)}
                            aria-label={
                              disabled ? `${section.name} (${disabledHint})` : section.name
                            }
                            disabled={disabled}
                            className={`flex w-full items-center gap-3 rounded-control border bg-surface px-3 py-2.5 text-left text-md hover:border-accent disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-border ${picked.has(section.id) ? 'border-accent' : 'border-border'}`}
                            onClick={() => toggle(section.id)}
                          >
                            {picked.has(section.id) ? (
                              <CheckSquare size={20} weight="fill" className="shrink-0 text-accent" />
                            ) : (
                              <Square size={20} className="shrink-0 text-muted" />
                            )}
                            <span className="min-w-0 flex-1">{section.name}</span>
                            {disabled && (
                              <span className="shrink-0 text-sm text-muted italic">
                                · {disabledHint}
                              </span>
                            )}
                          </button>
                        </li>
                      ) : (
                        <li key={section.id}>
                          <button
                            type="button"
                            aria-label={
                              disabled ? `${section.name} (${disabledHint})` : section.name
                            }
                            disabled={disabled}
                            className="flex w-full items-center justify-between gap-3 rounded-control border border-border bg-surface px-3 py-2.5 text-left text-md hover:border-accent disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-border"
                            onClick={() => onPick?.(section.id)}
                          >
                            {section.name}
                            {disabled && (
                              <span className="shrink-0 text-sm text-muted italic">
                                · {disabledHint}
                              </span>
                            )}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )
            })}
          </div>

          {multi && visible.length > 0 && (
            <button
              type="button"
              className="btn btn-primary mt-4 w-full"
              disabled={picked.size === 0}
              onClick={() => {
                onPickMultiple([...picked])
                setPicked(new Set())
              }}
            >
              {confirmLabel}
              {picked.size > 0 ? ` (${picked.size})` : ''}
            </button>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
