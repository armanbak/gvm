import * as Dialog from '@radix-ui/react-dialog'
import { X } from '@phosphor-icons/react'
import type { Category, Section } from '@wortschatz/shared'

interface SectionPickerProps {
  open: boolean
  categories: Category[]
  sections: Section[]
  onOpenChange: (open: boolean) => void
  onPick: (sectionId: string) => void
  /** Move and copy share the list; only the heading changes. */
  title?: string
}

/** Lets a bulk move choose its destination; sections are grouped by category. */
export function SectionPicker({
  open,
  categories,
  sections,
  onOpenChange,
  onPick,
  title = 'Move to section',
}: SectionPickerProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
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
            {sections.length === 0 && (
              <p className="text-base text-muted">
                You have no sections yet. Create one from a category first.
              </p>
            )}

            {categories.map((category) => {
              const owned = sections.filter((section) => section.categoryId === category.id)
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
                    {owned.map((section) => (
                      <li key={section.id}>
                        <button
                          type="button"
                          className="flex w-full items-center justify-between gap-3 rounded-control border border-border bg-surface px-3 py-2.5 text-left text-md hover:border-accent"
                          onClick={() => onPick(section.id)}
                        >
                          {section.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
