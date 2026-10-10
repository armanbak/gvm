import { useEffect, useRef, useState } from 'react'
import { Check, ClipboardText } from '@phosphor-icons/react'
import { fullPrompt, type ExampleLength, type LemmaForm, type PromptVersion } from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { Toast } from '../../components/ui/Toast'
import { copyText } from './copyText'
import { PromptPreviewDialog } from './PromptPreviewDialog'

/** The words slot every model understands; the reader swaps in their own list. */
export const PROMPT_PLACEHOLDER = '{{PASTE YOUR WORDS HERE}}'

/** Manual prompt text; follows the reader's AI preferences. */
export function aiPromptText(
  lemmaForm: LemmaForm,
  flexibleFields: boolean,
  promptVersion: PromptVersion = 'detailed',
  lengths: { examplesPerMeaning?: number; exampleLength?: ExampleLength; explanationSentences?: number } = {},
): string {
  return fullPrompt('generate', {
    words: [PROMPT_PLACEHOLDER],
    lemmaForm,
    flexibleFields,
    promptVersion,
    ...lengths,
  })
}

export const AI_PROMPT = aiPromptText('input', false)

/** Copy the generation prompt for another model, or read it before copying. */
export function CopyPromptButton() {
  const lemmaForm = useAppSelector((state) => state.settings.lemmaForm)
  const flexibleFields = useAppSelector((state) => state.settings.flexibleFields)
  const promptVersion = useAppSelector((state) => state.settings.promptVersion)
  const examplesPerMeaning = useAppSelector((state) => state.settings.examplesPerMeaning)
  const exampleLength = useAppSelector((state) => state.settings.exampleLength)
  const explanationSentences = useAppSelector((state) => state.settings.explanationSentences)
  const promptText = aiPromptText(lemmaForm, flexibleFields, promptVersion, {
    examplesPerMeaning,
    exampleLength,
    explanationSentences,
  })
  const [copied, setCopied] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy(): Promise<void> {
    const ok = await copyText(promptText)
    if (!ok) {
      setToast('The browser blocked the copy — open Preview prompt instead.')
      return
    }
    setCopied(true)
    setToast('AI prompt copied to the clipboard.')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), 2000)
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-outline" onClick={() => void copy()}>
          {copied ? <Check size={18} weight="bold" /> : <ClipboardText size={18} weight="bold" />}
          {copied ? 'Copied' : 'Copy AI prompt'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => setPreview(true)}>
          Preview prompt
        </button>
      </div>

      <PromptPreviewDialog
        open={preview}
        onOpenChange={setPreview}
        text={promptText}
        onCopied={() => setToast('AI prompt copied to the clipboard.')}
      />
      <Toast message={toast} onExpire={() => setToast(null)} />
    </>
  )
}
