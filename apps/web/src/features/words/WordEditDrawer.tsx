import * as Dialog from '@radix-ui/react-dialog'
import { X } from '@phosphor-icons/react'
import { WordEditorForm } from './WordEditorForm'

interface WordEditDrawerProps {
  open: boolean
  /** Null opens a new word. */
  wordId: string | null
  onOpenChange: (open: boolean) => void
  /** Fired after a save so the list can refresh without starting over. */
  onChanged: () => void
  /** Fired after a delete so the list can drop the word in place. */
  onDeleted: (wordId: string) => void
}

/** Desktop edit surface: the full editor in a right-hand drawer. */
export function WordEditDrawer({ open, wordId, onOpenChange, onChanged, onDeleted }: WordEditDrawerProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[min(680px,100vw)] flex-col border-l border-border bg-surface shadow-card focus:outline-none"
        >
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <Dialog.Title className="text-lg font-bold">Edit word</Dialog.Title>
            <button
              type="button"
              className="icon-btn h-9 w-9"
              aria-label="Close editor"
              onClick={() => onOpenChange(false)}
            >
              <X size={20} weight="bold" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <WordEditorForm
              wordId={wordId}
              from="/library"
              embedded
              onLeave={() => {
                onChanged()
                onOpenChange(false)
              }}
              onDeleted={(id) => {
                onDeleted(id)
              }}
            />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
