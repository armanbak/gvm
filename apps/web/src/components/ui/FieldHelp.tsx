import * as Dialog from '@radix-ui/react-dialog'
import { Question } from '@phosphor-icons/react'
import type { ReactNode } from 'react'

interface FieldHelpProps {
  /** The option it explains; the button reads "Help: <label>". */
  label: string
  children: ReactNode
}

/**
 * A small "?" button that opens a dialog explaining one setting. Used
 * instead of inline helper paragraphs so the page stays scannable and every
 * explanation lives exactly one tap away.
 */
export function FieldHelp({ label, children }: FieldHelpProps) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="icon-btn h-7 w-7 shrink-0"
          aria-label={`Help: ${label}`}
        >
          <Question size={16} />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 max-h-[80vh] w-[min(420px,92vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-card border border-border bg-surface p-5 shadow-card focus:outline-none"
          aria-describedby={undefined}
        >
          <Dialog.Title className="text-lg font-bold">{label}</Dialog.Title>
          <div className="mt-2 space-y-2 text-base text-muted">{children}</div>
          <Dialog.Close asChild>
            <button type="button" className="btn btn-outline mt-5 w-full">
              Close
            </button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
