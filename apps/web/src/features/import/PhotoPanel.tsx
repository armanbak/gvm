import { useMemo, useState } from 'react'
import { CheckSquare, Sparkle, Square, TextT } from '@phosphor-icons/react'
import {
  EXTRACT_MARKING_LABELS,
  EXTRACT_MARKINGS,
  GEMINI_MODELS,
  normalizeExtractedWord,
  type AiExtractItem,
  type ExtractMarking,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { SelectField } from '../../components/ui/FormField'
import { Spinner } from '../../components/ui/Spinner'
import { messageFor } from '../account/apiError'
import { useExtractWordsMutation } from '../api/apiSlice'
import { AiDialog } from '../ai/AiDialog'
import { downscaleImage, type ImageProblem } from '../review/imageDownscale'
import { TextDropzone } from '../review/TextDropzone'

const MARKING_OPTIONS = EXTRACT_MARKINGS.map((value) => ({
  value,
  label: EXTRACT_MARKING_LABELS[value],
}))

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({ value: model.id, label: model.label }))

function photoProblem(problem: ImageProblem): string {
  if (problem === 'type') return 'That file is not a photo. Choose a JPG, PNG, WebP or HEIC image.'
  if (problem === 'size') return 'That photo is larger than 8 MB. Choose a smaller one.'
  return 'The photo could not be read. Try taking it again.'
}

/**
 * Turns a photo of a marked-up German text into a selectable list of words.
 * Nothing is generated or saved here: the chosen words are handed to the
 * normal AI dialog, which writes the full entries into the library.
 */
export function PhotoPanel() {
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const [extract, extractState] = useExtractWordsMutation()
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [photo, setPhoto] = useState<{ data: string; previewUrl: string } | null>(null)
  const [marking, setMarking] = useState<ExtractMarking>('all')
  const [model, setModel] = useState(defaultModel)
  const [items, setItems] = useState<AiExtractItem[] | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [aiOpen, setAiOpen] = useState(false)

  const chosen = useMemo(() => items?.filter((item) => selected.has(item.word)) ?? [], [items, selected])
  const seed = chosen.map((item) => item.word).join('\n')
  // A highlighted verb alone cannot show a separable prefix or a fixed
  // preposition; hand each word's sentence to the AI dialog so it can.
  const seedContexts = useMemo(
    () =>
      Object.fromEntries(
        chosen
          .filter((item): item is AiExtractItem & { context: string } => Boolean(item.context))
          .map((item) => [item.word, item.context]),
      ),
    [chosen],
  )

  async function onFile(file: File | undefined): Promise<void> {
    if (!file) return
    setError(null)
    setItems(null)
    setSelected(new Set())
    try {
      const image = await downscaleImage(file)
      if (previewUrl) URL.revokeObjectURL(previewUrl)
      setPhoto({ data: image.data, previewUrl: image.previewUrl })
      setPreviewUrl(image.previewUrl)
    } catch (problem) {
      setError(photoProblem(problem as ImageProblem))
    }
  }

  function clearPhoto(): void {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(null)
    setPhoto(null)
    setItems(null)
    setSelected(new Set())
    setError(null)
  }

  async function runExtraction(): Promise<void> {
    if (!photo || extractState.isLoading) return
    setError(null)
    try {
      const answer = await extract({
        image: { mimeType: 'image/jpeg', data: photo.data },
        marking,
        model,
      }).unwrap()
      const seen = new Set<string>()
      const words = answer.extraction.words.map(normalizeExtractedWord).filter((item) => {
        if (seen.has(item.word)) return false
        seen.add(item.word)
        return true
      })
      setItems(words)
      setSelected(new Set(words.map((item) => item.word)))
    } catch (failure) {
      setError(messageFor(failure, 'Die Wörter konnten nicht gelesen werden. Versuch es noch einmal.'))
    }
  }

  function toggle(word: string): void {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(word)) next.delete(word)
      else next.add(word)
      return next
    })
  }

  const allSelected = items !== null && items.length > 0 && selected.size === items.length

  return (
    <div className="space-y-4">
      <p className="text-base text-muted">
        Fotografiere eine markierte deutsche Textstelle. Die KI liest nur, was du markiert hast,
        und du entscheidest danach, welche Wörter in deine Liste wandern.
      </p>

      <div className="card space-y-3">
        <TextDropzone
          previewUrl={previewUrl}
          disabled={extractState.isLoading}
          onFile={(file) => void onFile(file)}
          onClear={clearPhoto}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label="Welche Markierung?"
            value={marking}
            options={MARKING_OPTIONS}
            onChange={(value) => setMarking(value as ExtractMarking)}
          />
          <SelectField
            label="KI-Modell"
            value={model}
            options={MODEL_OPTIONS}
            onChange={setModel}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!photo || extractState.isLoading}
            onClick={() => void runExtraction()}
          >
            {extractState.isLoading ? <Spinner size={16} /> : <Sparkle size={17} weight="bold" />}
            {extractState.isLoading ? 'Wird gelesen…' : 'Wörter lesen'}
          </button>
          {items !== null && (
            <button
              type="button"
              className="btn btn-outline"
              disabled={extractState.isLoading}
              onClick={() => void runExtraction()}
            >
              Noch einmal lesen
            </button>
          )}
        </div>

        {error && (
          <p role="alert" className="field-error">
            {error}
          </p>
        )}
      </div>

      {items !== null && (
        <div className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">
              {items.length === 0
                ? 'Keine markierten Wörter gefunden'
                : `${items.length} ${items.length === 1 ? 'Wort' : 'Wörter'} gefunden`}
            </h2>
            {items.length > 0 && (
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() =>
                    setSelected(allSelected ? new Set() : new Set(items.map((item) => item.word)))
                  }
                >
                  {allSelected ? <Square size={16} /> : <CheckSquare size={16} />}
                  {allSelected ? 'Nichts auswählen' : 'Alle auswählen'}
                </button>
              </div>
            )}
          </div>

          {items.length === 0 && (
            <p className="text-base text-muted">
              Auf dem Foto war keine passende Markierung zu erkennen. Wähle eine andere
              Markierungsart oder ein schärferes Foto.
            </p>
          )}

          {items.length > 0 && (
            <ul className="divide-y divide-border">
              {items.map((item, index) => {
                const isSelected = selected.has(item.word)
                return (
                  <li key={`${item.word}-${index}`}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      className="flex w-full items-start gap-3 py-2 text-left"
                      onClick={() => toggle(item.word)}
                    >
                      <span className="mt-0.5 text-accent-strong" aria-hidden>
                        {isSelected ? <CheckSquare size={20} weight="fill" /> : <Square size={20} />}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-semibold">{item.word}</span>
                        {item.context && (
                          <span className="mt-0.5 block text-sm text-muted">{item.context}</span>
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-primary"
              disabled={chosen.length === 0}
              onClick={() => setAiOpen(true)}
            >
              <TextT size={17} weight="bold" />
              {chosen.length === 0
                ? 'Wörter auswählen'
                : `${chosen.length} ${chosen.length === 1 ? 'Wort' : 'Wörter'} mit KI ausarbeiten`}
            </button>
          </div>
        </div>
      )}

      <AiDialog
        open={aiOpen}
        onOpenChange={setAiOpen}
        mode="save"
        initial={seed}
        initialContexts={seedContexts}
        initialModel={model}
        saveLabel="In die Wortliste speichern"
      />
    </div>
  )
}
