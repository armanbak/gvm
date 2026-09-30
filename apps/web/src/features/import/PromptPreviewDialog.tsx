import { useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Check, X } from '@phosphor-icons/react'
import { copyText } from './copyText'

interface PromptPreviewDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  text: string
  onCopied: () => void
}

/** Read the exact prompt before it goes to the clipboard, and copy it from here. */
export function PromptPreviewDialog({
  open,
  onOpenChange,
  text,
  onCopied,
}: PromptPreviewDialogProps) {
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // A fresh opening starts from a clean slate, whatever the last visit did.
  useEffect(() => {
    if (open) return
    setCopied(false)
    setError(null)
  }, [open])

  async function copy(): Promise<void> {
    setBusy(true)
    setError(null)
    const ok = await copyText(text)
    setBusy(false)
    if (ok) {
      setCopied(true)
      onCopied()
    } else {
      setError('This browser blocked the copy. Select the text below and copy it by hand.')
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(640px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-card border border-border bg-surface p-5 shadow-card focus:outline-none">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-lg font-bold">AI prompt</Dialog.Title>
              <Dialog.Description className="mt-1 text-base text-muted">
                Paste this into any model, then paste its answer back into the AI answer tab.
              </Dialog.Description>
            </div>
            <button
              type="button"
              className="icon-btn h-9 w-9 shrink-0"
              aria-label="Close"
              onClick={() => onOpenChange(false)}
            >
              <X size={18} />
            </button>
          </div>

          <pre className="mt-3 max-h-[55vh] overflow-y-auto whitespace-pre-wrap rounded-control border border-border bg-surface-2 p-3 text-sm">
            {text}
          </pre>

          {error && (
            <p role="alert" className="field-error mt-2">
              {error}
            </p>
          )}

          <div className="mt-4 flex gap-2">
            <button
              type="button"
              className="btn btn-outline flex-1"
              onClick={() => onOpenChange(false)}
            >
              Close
            </button>
            <button
              type="button"
              className="btn btn-primary flex-1"
              disabled={busy}
              onClick={() => void copy()}
            >
              {copied && <Check size={18} weight="bold" />}
              {busy ? 'Copying…' : copied ? 'Copied' : 'Copy prompt'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
