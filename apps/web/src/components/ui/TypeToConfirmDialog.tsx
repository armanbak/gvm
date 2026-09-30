import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { TextField } from './FormField'

interface TypeToConfirmDialogProps {
  open: boolean
  title: string
  description: string
  /** The exact word the reader has to type before the button unlocks. */
  word: string
  confirmLabel: string
  busy?: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}

/**
 * The confirmation for the one action that throws everything away. Typing the
 * word is the guard: it cannot be muscle-memorised the way a dialog button is.
 */
export function TypeToConfirmDialog({
  open,
  title,
  description,
  word,
  confirmLabel,
  busy,
  onOpenChange,
  onConfirm,
}: TypeToConfirmDialogProps) {
  const [typed, setTyped] = useState('')
  const matches = typed.trim() === word

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) setTyped('')
        onOpenChange(next)
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Content
          role="alertdialog"
          className="fixed left-1/2 top-1/2 z-50 w-[min(420px,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-card border border-border bg-surface p-5 shadow-card focus:outline-none"
        >
          <Dialog.Title className="text-lg font-bold">{title}</Dialog.Title>
          <Dialog.Description className="mt-2 text-base text-muted">
            {description}
          </Dialog.Description>
          <form
            className="mt-4"
            onSubmit={(event) => {
              event.preventDefault()
              if (matches) onConfirm()
            }}
          >
            <TextField label={`Type ${word} to confirm`} value={typed} onChange={setTyped} />
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                className="btn btn-outline flex-1"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-danger flex-1" disabled={!matches || busy}>
                {busy ? 'Working…' : confirmLabel}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
