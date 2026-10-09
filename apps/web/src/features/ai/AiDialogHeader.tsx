import * as Dialog from '@radix-ui/react-dialog'
import { Eraser, X } from '@phosphor-icons/react'
import type { AiRequest } from '@wortschatz/shared'

export type AiDialogTask = Extract<
  AiRequest['task'],
  | 'generate'
  | 'regenerate'
  | 'meaning_for_selection'
  | 'derive_noun_from_verb'
  | 'derive_verb_from_noun'
>

const TITLES: Record<AiDialogTask, string> = {
  generate: 'Add words with AI',
  regenerate: 'Generate with AI',
  meaning_for_selection: 'Explain the selection',
  derive_noun_from_verb: 'Derive with AI',
  derive_verb_from_noun: 'Derive with AI',
}

const DESCRIPTIONS: Record<AiDialogTask, string> = {
  generate:
    'List the German words you want to learn. Gemini writes the Persian meanings and examples.',
  regenerate: 'Gemini rewrites this entry and keeps its type.',
  meaning_for_selection: 'Gemini explains the text you selected, using the sentence around it.',
  derive_noun_from_verb: 'Gemini writes the entry that belongs to this one, in the matching type.',
  derive_verb_from_noun: 'Gemini writes the entry that belongs to this one, in the matching type.',
}

/** Title, one line of guidance, and the way out of the dialog. */
export function AiDialogHeader({
  task,
  onClose,
  onClear,
}: {
  task: AiDialogTask
  onClose: () => void
  /** Shown only when there is generated output to discard. */
  onClear?: () => void
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <Dialog.Title className="text-lg font-bold">{TITLES[task]}</Dialog.Title>
        <Dialog.Description className="mt-1 text-base text-muted">
          {DESCRIPTIONS[task]}
        </Dialog.Description>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {onClear && (
          <button
            type="button"
            className="icon-btn h-9 w-9"
            aria-label="Clear results"
            onClick={onClear}
          >
            <Eraser size={18} />
          </button>
        )}
        <button
          type="button"
          className="icon-btn h-9 w-9"
          aria-label="Close"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>
    </div>
  )
}
