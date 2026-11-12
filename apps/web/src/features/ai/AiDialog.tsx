import { useEffect, useMemo, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Sparkle } from '@phosphor-icons/react'
import {
  aiWordToWord,
  entriesFromAiWords,
  entryKey,
  GEMINI_MODELS,
  normalizeExtractedWord,
  normalizeGermanLemma,
  type AiWord,
  type ImportTarget,
  type Word,
  type WordType,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { topLayerTarget } from '../../lib/topLayer'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { SelectField, TextArea, TextField } from '../../components/ui/FormField'
import { Toast } from '../../components/ui/Toast'
import {
  detailsFor,
  isMissingSectionError,
  messageFor,
  type AiFailureDetails,
} from '../account/apiError'
import {
  useCreateWordMutation,
  useGenerateWordsMutation,
  useImportCommitMutation,
  useLazyListExistingWordsQuery,
} from '../api/apiSlice'
import { AiResults } from './AiResults'
import { AiDialogHeader, type AiDialogTask } from './AiDialogHeader'
import { AiLoadingSkeleton } from './AiLoadingSkeleton'
import { invalidRetryWords, runBatches, type BatchFailure, type InvalidReport } from './batchFetch'
import { BatchProblems } from './BatchProblems'
import { contextNoteFor } from './contextMeaning'

export interface AiDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** `save` writes every result into the library; `fill` hands one back to the editor. */
  mode: 'save' | 'fill'
  initial?: string
  /**
   * German sentences that belong to individual requested words, keyed by the
   * word. Photo import sends these so the model can resolve separable verbs
   * ("gebe … auf" → "aufgeben") and preposition-specific meanings.
   */
  initialContexts?: Record<string, string>
  /** Model preselected for this run; defaults to the saved default model. */
  initialModel?: string
  initialType?: WordType
  onFill?: (word: Word) => void
  /** Called once every result has been written, so the list can start over. */
  onSaved?: () => void
  /** Which model call to run; only `generate` reads `text` as a word list. */
  task?: AiDialogTask
  /** The sentence the selection came from, so the answer has context. */
  context?: string
  /** The exact tapped subtitle line; `context` may include neighbouring cues. */
  cue?: string
  /** Where a saved entry should land; empty keeps it in the library only. */
  sectionIds?: string[]
  /** Human name of `sectionIds[0]`, shown so the save destination is explicit. */
  sectionName?: string
  /** Direct category filing; used when the Library is scoped to a category. */
  categoryIds?: string[]
  /** Human name of `categoryIds[0]`, shown in the destination notice. */
  categoryName?: string
  /** Overrides the default save button wording. */
  saveLabel?: string
  /**
   * Kept for callers that historically forced duplicate skipping. The save
   * panel now always offers the choice; matching lemmas are skipped by default.
   */
  dedupeLemmas?: boolean
  /** Reports the lemmas that were skipped as duplicates, for caller feedback. */
  onDuplicatesSkipped?: (lemmas: string[]) => void
}

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({ value: model.id, label: model.label }))

function splitWords(value: string): string[] {
  return value
    .split(/[\n,;]+/)
    .map((word) => word.trim())
    .filter(Boolean)
}

/** Long lists go out in small batches: one big request almost always comes back broken. */
function clampBatchSize(value: unknown): number {
  const size = typeof value === 'number' ? Math.round(value) : Number.NaN
  if (!Number.isFinite(size)) return 5
  return Math.min(5, Math.max(1, size))
}

/**
 * Appends fetched words without duplicating ones already shown. Generating
 * again (e.g. for the words that did not come back) must never wipe what is
 * already there — closing and reopening the dialog starts over instead.
 */
function mergeAiWords(prev: AiWord[], next: AiWord[]): AiWord[] {
  const seen = new Set(prev.map((word) => normalizeGermanLemma(word.lemma)))
  const fresh = next.filter((word) => {
    const key = normalizeGermanLemma(word.lemma)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return [...prev, ...fresh]
}

/** The one AI surface: type words, review what came back, then act on it. */
export function AiDialog({
  open,
  onOpenChange,
  mode,
  initial,
  initialContexts,
  initialModel,
  initialType,
  onFill,
  onSaved,
  task,
  context,
  cue,
  sectionIds = [],
  sectionName,
  categoryIds = [],
  categoryName,
  saveLabel,
  onDuplicatesSkipped,
}: AiDialogProps) {
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const batchSizeSetting = clampBatchSize(useAppSelector((state) => state.settings.aiBatchSize))
  const [generate, generateState] = useGenerateWordsMutation()
  const [createWord, createState] = useCreateWordMutation()
  const [commitImport, commitState] = useImportCommitMutation()
  const [fetchExistingWords] = useLazyListExistingWordsQuery()

  const [text, setText] = useState(initial ?? '')
  const [model, setModel] = useState(initialModel ?? defaultModel)
  const [results, setResults] = useState<AiWord[]>([])
  const [selected, setSelected] = useState(0)
  /** What the save run does when the library already has this lemma. */
  const [duplicateMode, setDuplicateMode] = useState<'skip' | 'add' | 'replace' | 'link'>('skip')
  const [error, setError] = useState<AiFailureDetails | null>(null)
  const [copied, setCopied] = useState(false)
  const [progress, setProgress] = useState<{
    done: number
    total: number
    wait: number | null
  } | null>(null)
  const [failed, setFailed] = useState<string[]>([])
  const [failures, setFailures] = useState<BatchFailure[]>([])
  const [invalid, setInvalid] = useState<InvalidReport[]>([])
  const [notices, setNotices] = useState<string[]>([])
  const [saveReport, setSaveReport] = useState<{
    saved: number
    total: number
    failed: { lemma: string; message: string }[]
    libraryFallback: boolean
  } | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  // Sync guard so two rapid clicks produce one request even before isLoading flips.
  const inFlightRef = useRef(false)
  const requestIdRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  // Saving now starts with a library check, so guard that window too.
  const savingRef = useRef(false)
  const [saving, setSaving] = useState(false)

  // Photo import gives each requested word its own sentence. Normalise the
  // keys so edited spelling, capitalization or a leading article still find
  // the sentence the word came from.
  const contextMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const [word, sentence] of Object.entries(initialContexts ?? {})) {
      const key = normalizeGermanLemma(word)
      const text = sentence?.trim()
      if (key && text) map.set(key, text)
    }
    return map
  }, [initialContexts])
  // Reset only when the contents change, not when the parent hands us a new
  // object with the same entries on every render.
  const contextSignature = useMemo(
    () =>
      [...contextMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([word, sentence]) => `${word}\u0000${sentence}`)
        .join('\u0001'),
    [contextMap],
  )

  /** The sentence the requested word came from, if one travelled along. */
  function contextForWord(word: string): string | null {
    const key = normalizeGermanLemma(word)
    const direct = contextMap.get(key)
    if (direct) return direct
    // The model may correct the lemma to the full separable infinitive
    // ("gebe" in "Ich gebe nicht auf" → "aufgeben"). Match that answer back
    // to the sentence it was requested with.
    for (const [requested, sentence] of contextMap) {
      const resolved = normalizeExtractedWord({ word: requested, context: sentence })
      if (normalizeGermanLemma(resolved.word) === key) return sentence
    }
    return null
  }

  /** Wipes the generated output; the typed input and model choice stay put. */
  function resetOutput(): void {
    setResults([])
    setSelected(0)
    setError(null)
    setProgress(null)
    setFailed([])
    setFailures([])
    setInvalid([])
    setNotices([])
    setSaveReport(null)
    setToast(null)
  }

  useEffect(() => {
    if (!open) return
    setText(initial ?? '')
    setModel(initialModel ?? defaultModel)
    resetOutput()
  }, [open, initial, initialModel, defaultModel, contextSignature])

  // Abort a running request on unmount only. The request itself is started from
  // the click handler below, never from an effect, so StrictMode never fires it twice.
  useEffect(() => () => abortRef.current?.abort(), [])

  const isSave = mode === 'save'
  const which = task ?? (isSave ? 'generate' : 'regenerate')
  const busy =
    generateState.isLoading ||
    createState.isLoading ||
    commitState.isLoading ||
    saving ||
    progress !== null

  /**
   * One batch at a time so a failure only loses its own ten words, never the
   * whole list. Every failure keeps its reason; rate-limited batches wait
   * visibly and resume — never silently.
   */
  async function fetchBatches(
    queue: string[],
    controller: AbortController,
    batchSize: number = batchSizeSetting,
  ): Promise<{
    found: AiWord[]
    missed: string[]
    failures: BatchFailure[]
    invalid: InvalidReport[]
    notices: string[]
    firstError: unknown
  }> {
    const hasContext = queue.some((word) => (contextForWord(word) ?? '').trim().length > 0)
    const outcome = await runBatches({
      queue,
      batchSize,
      model,
      send: (request) => generate(request).unwrap(),
      // Photo import carries the sentence each word was marked in: send it
      // aligned with the word so the model can resolve separable verbs and
      // preposition-specific meanings. Context-free imports stay byte-identical.
      makeRequest: hasContext
        ? (batch, index, batchCount, keyOffset, requestModel) => ({
            task: 'generate',
            model: requestModel,
            words: batch,
            contexts: batch.map((word) => contextForWord(word) ?? ''),
            batchIndex: index,
            batchCount,
            keyOffset,
          })
        : undefined,
      onProgress: (done, total, waitSeconds) => {
        if (controller.signal.aborted) return
        if (total > 1 || waitSeconds !== null) setProgress({ done, total, wait: waitSeconds })
      },
      isAborted: () => controller.signal.aborted,
    })
    if (!controller.signal.aborted) setProgress(null)
    return { ...outcome, firstError: outcome.failures[0]?.error ?? null }
  }

  async function run(): Promise<void> {
    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId
    console.warn(`[ai-dialog] request ${requestId} click task=${which} model=${model}`)
    // Ignore repeat clicks while a request is running; the button is also disabled.
    if (inFlightRef.current) {
      console.warn(`[ai-dialog] request ${requestId} ignored duplicate (already in flight)`)
      return
    }
    const words = which === 'generate' ? splitWords(text) : []
    const lemma = text.trim()
    if ((which === 'generate' && words.length === 0) || (which !== 'generate' && !lemma)) return
    inFlightRef.current = true
    setSaveReport(null)
    const controller = new AbortController()
    abortRef.current = controller
    try {
      if (which === 'generate') {
        const {
          found,
          missed,
          failures,
          invalid: bad,
          notices: notes,
          firstError,
        } = await fetchBatches(words, controller)
        if (controller.signal.aborted) return
        // Merge, never replace: a second Generate keeps the earlier words.
        setResults((prev) => mergeAiWords(prev, found))
        setSelected(0)
        setFailed(missed)
        setFailures(failures)
        setInvalid(bad)
        setNotices(notes)
        setError(
          found.length === 0
            ? firstError
              ? detailsFor(firstError, 'Something went wrong while talking to Gemini.')
              : { message: 'Nothing came back for that. Check the spelling and try again.' }
            : null,
        )
        console.warn(`[ai-dialog] request ${requestId} done words=${found.length}`)
        return
      }
      const answer = await generate({
        task: which,
        model,
        words: undefined,
        lemma: which === 'meaning_for_selection' ? undefined : lemma,
        type: which === 'meaning_for_selection' ? undefined : initialType,
        selection: which === 'meaning_for_selection' ? lemma : undefined,
        context: which === 'meaning_for_selection' ? context : undefined,
        cue: which === 'meaning_for_selection' ? cue : undefined,
      }).unwrap()
      if (controller.signal.aborted) return
      setResults(answer.words)
      setSelected(0)
      setFailed([])
      setError(
        answer.words.length === 0
          ? { message: 'Nothing came back for that. Check the spelling and try again.' }
          : null,
      )
      console.warn(`[ai-dialog] request ${requestId} done words=${answer.words.length}`)
    } catch (err) {
      if (controller.signal.aborted) return
      setResults([])
      setError(detailsFor(err, 'Something went wrong while talking to Gemini.'))
      console.warn(`[ai-dialog] request ${requestId} failed`)
    } finally {
      inFlightRef.current = false
      if (abortRef.current === controller) abortRef.current = null
    }
  }

  async function retryFailed(): Promise<void> {
    if (inFlightRef.current || failed.length === 0) return
    inFlightRef.current = true
    setSaveReport(null)
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const outcome = await fetchBatches(failed, controller)
      if (controller.signal.aborted) return
      applyBatchOutcome(outcome)
    } catch (err) {
      if (controller.signal.aborted) return
      setError(detailsFor(err, 'Something went wrong while talking to Gemini.'))
    } finally {
      inFlightRef.current = false
      if (abortRef.current === controller) abortRef.current = null
    }
  }

  async function retryInvalid(): Promise<void> {
    const queue = invalidRetryWords(invalid)
    if (inFlightRef.current || queue.length === 0) return
    inFlightRef.current = true
    setSaveReport(null)
    const controller = new AbortController()
    abortRef.current = controller
    try {
      // One word per request: tricky entries get the model's full attention.
      const outcome = await fetchBatches(queue, controller, 1)
      if (controller.signal.aborted) return
      applyBatchOutcome(outcome)
    } catch (err) {
      if (controller.signal.aborted) return
      setError(detailsFor(err, 'Something went wrong while talking to Gemini.'))
    } finally {
      inFlightRef.current = false
      if (abortRef.current === controller) abortRef.current = null
    }
  }

  /**
   * Merges one retry run into the dialog: new words join the list, the
   * remaining failures replace the old boxes, and the user always hears what
   * happened — an addition count, or the reason when nothing came back.
   */
  function applyBatchOutcome(outcome: {
    found: AiWord[]
    missed: string[]
    failures: BatchFailure[]
    invalid: InvalidReport[]
    notices: string[]
    firstError: unknown
  }): void {
    setResults((prev) => mergeAiWords(prev, outcome.found))
    setFailed(outcome.missed)
    setFailures(outcome.failures)
    setInvalid(outcome.invalid)
    setNotices(outcome.notices)
    if (outcome.found.length > 0) {
      setError(null)
      setToast(`Added ${outcome.found.length} ${outcome.found.length === 1 ? 'word' : 'words'}.`)
    } else if (outcome.firstError) {
      setError(detailsFor(outcome.firstError, 'Something went wrong while talking to Gemini.'))
    }
  }

  /** Discards the generated output; asks first when a lot is on screen. */
  function clearResults(): void {
    if (results.length > 5) {
      setConfirmClear(true)
      return
    }
    resetOutput()
  }

  /** Per-word sentence when one travelled with the import, else the shared one. */
  function sentenceForAnswer(answer: AiWord): { sentence: string | null; cue: string | null } {
    const own = contextForWord(answer.lemma)
    if (own) return { sentence: own, cue: own }
    return { sentence: context ?? null, cue: cue ?? null }
  }

  async function save(): Promise<void> {
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    try {
      // The save panel decides what a library duplicate means: skip it, keep
      // another copy, replace the stored entry, or reuse it (link it into the
      // selected section/category). The check is best-effort: a failure must
      // not block a save the user explicitly asked for.
      let existingByKey = new Map<
        string,
        { id: string; lemma: string; sectionIds?: string[]; categoryIds?: string[] }
      >()
      try {
        // Force a fresh read: a word saved moments ago must not look new again.
        const existing = await fetchExistingWords(undefined, false).unwrap()
        existingByKey = new Map((existing.words ?? []).map((entry) => [entry.key, entry]))
      } catch {
        /* offline or endpoint unavailable: save without the library comparison */
      }

      const target: ImportTarget | undefined = sectionIds[0]
        ? { sectionId: sectionIds[0] }
        : categoryIds[0]
          ? { categoryId: categoryIds[0] }
          : undefined

      /** Writes a duplicate through the import commit path, which can update
       * the stored word and add the missing section link in one step. */
      async function commitDuplicate(
        answer: AiWord,
        existingId: string,
        choice: 'replace' | 'linkOnly',
      ): Promise<void> {
        const entry = entriesFromAiWords([answer])[0]!
        try {
          await commitImport({
            items: [{ entry, choice, existingId }],
            ...(target ? { target } : {}),
          }).unwrap()
        } catch (err) {
          // A section deleted in another tab must not lose a replacement:
          // retry the content update without the missing target.
          if (choice === 'replace' && target && isMissingSectionError(err)) {
            await commitImport({ items: [{ entry, choice, existingId }] }).unwrap()
            return
          }
          throw err
        }
      }

      // Every result gets its own attempt: one failure no longer blocks the
      // rest, and the report names exactly which words failed and why.
      // A deleted target section falls back to library-only for that word,
      // with an explicit notice instead of a blanket 404.
      const remaining: AiWord[] = []
      const failedSaves: { lemma: string; message: string }[] = []
      const skippedLemmas: string[] = []
      let saved = 0
      let libraryFallback = false
      for (const answer of results) {
        const existing = existingByKey.get(entryKey(answer))
        if (existing && duplicateMode !== 'add') {
          if (duplicateMode === 'skip') {
            skippedLemmas.push(answer.lemma)
            continue
          }
          if (duplicateMode === 'link') {
            // "Use the existing word" only makes sense when there is a place
            // to link it to. If it already sits there, it is a plain skip.
            if (!target) {
              skippedLemmas.push(answer.lemma)
              continue
            }
            const alreadyFiled = target.sectionId
              ? existing.sectionIds?.includes(target.sectionId)
              : target.categoryId
                ? existing.categoryIds?.includes(target.categoryId)
                : false
            if (alreadyFiled) {
              skippedLemmas.push(answer.lemma)
              continue
            }
            try {
              await commitDuplicate(answer, existing.id, 'linkOnly')
              saved += 1
            } catch (err) {
              failedSaves.push({
                lemma: answer.lemma,
                message: messageFor(err, 'That word could not be added to this place.'),
              })
              remaining.push(answer)
            }
            continue
          }
          // Replace: the stored entry takes the freshly generated content and
          // keeps its place in the library.
          try {
            await commitDuplicate(answer, existing.id, 'replace')
            saved += 1
          } catch (err) {
            failedSaves.push({
              lemma: answer.lemma,
              message: messageFor(err, 'That word could not be replaced.'),
            })
            remaining.push(answer)
          }
          continue
        }

        let word: Word
        try {
          const noteSource = sentenceForAnswer(answer)
          word = aiWordToWord(
            answer,
            contextNoteFor(answer, noteSource.sentence, noteSource.cue ?? undefined),
          )
        } catch {
          failedSaves.push({ lemma: answer.lemma, message: 'That entry failed validation.' })
          remaining.push(answer)
          continue
        }
        try {
          await createWord({ word, sectionIds, categoryIds }).unwrap()
          saved += 1
        } catch (err) {
          // A folder deleted in another tab must not lose the word: retry
          // without the missing target, then without any target at all.
          const canFallBack = sectionIds.length > 0 || categoryIds.length > 0
          if (canFallBack) {
            try {
              await createWord({
                word,
                sectionIds: [],
                categoryIds,
              }).unwrap()
              saved += 1
              libraryFallback = true
              continue
            } catch {
              try {
                await createWord({ word, sectionIds: [], categoryIds: [] }).unwrap()
                saved += 1
                libraryFallback = true
                continue
              } catch {
                // Fall through to the regular failure report below.
              }
            }
          }
          failedSaves.push({
            lemma: answer.lemma,
            message: messageFor(err, 'That word could not be saved.'),
          })
          remaining.push(answer)
        }
      }
      if (skippedLemmas.length > 0) onDuplicatesSkipped?.(skippedLemmas)
      if (failedSaves.length === 0) {
        onSaved?.()
        onOpenChange(false)
        return
      }
      setResults(remaining)
      setSelected(0)
      setSaveReport({
        saved,
        total: saved + failedSaves.length,
        failed: failedSaves,
        libraryFallback,
      })
      // A partial save is easy to miss above the fold: announce it too.
      setToast(
        `Saved ${saved} of ${saved + failedSaves.length} words — ${failedSaves.length} failed.`,
      )
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  function technicalText(info: AiFailureDetails): string {
    return [
      `httpStatus: ${info.httpStatus ?? '-'}`,
      `geminiStatus: ${info.geminiStatus ?? '-'}`,
      `message: ${info.detail ?? info.message}`,
      info.retryAfterSeconds !== undefined ? `retryAfterSeconds: ${info.retryAfterSeconds}` : null,
    ]
      .filter(Boolean)
      .join('\n')
  }

  async function copyTechnical(info: AiFailureDetails): Promise<void> {
    try {
      await navigator.clipboard.writeText(`${info.message}\n${technicalText(info)}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  function fill(): void {
    const answer = results[selected]
    if (!answer || !onFill) return
    try {
      const noteSource = sentenceForAnswer(answer)
      onFill(
        aiWordToWord(
          answer,
          contextNoteFor(answer, noteSource.sentence, noteSource.cue ?? undefined),
        ),
      )
    } catch {
      setError({ message: 'That entry could not be used. Try generating it again.' })
      return
    }
    onOpenChange(false)
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={topLayerTarget() ?? undefined}>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(640px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-card border border-border bg-surface p-5 shadow-card focus:outline-none">
          <AiDialogHeader
            task={which}
            onClose={() => onOpenChange(false)}
            onClear={results.length > 0 && !busy ? clearResults : undefined}
          />
          <ConfirmDialog
            open={confirmClear}
            title={`Clear these ${results.length} words?`}
            description="The generated output goes away. Your typed list stays, so you can generate again."
            confirmLabel="Clear"
            onOpenChange={setConfirmClear}
            onConfirm={() => {
              setConfirmClear(false)
              resetOutput()
            }}
          />

          <div className="mt-4 space-y-3">
            {which === 'generate' ? (
              <TextArea
                label="German words or phrases"
                value={text}
                rows={4}
                maxLength={2000}
                placeholder={'Bahnhof\nübermorgen, sich beeilen'}
                onChange={setText}
              />
            ) : which === 'meaning_for_selection' ? (
              <TextField
                label="Selected text"
                value={text}
                maxLength={600}
                placeholder="The text you highlighted"
                onChange={setText}
              />
            ) : (
              <TextField
                label="Word"
                value={text}
                maxLength={120}
                placeholder={initial ?? ''}
                onChange={setText}
              />
            )}
            <SelectField label="Model" value={model} options={MODEL_OPTIONS} onChange={setModel} />
          </div>

          <button
            type="button"
            className="btn btn-primary mt-4 w-full"
            disabled={busy || text.trim().length === 0}
            onClick={() => void run()}
          >
            <Sparkle size={18} weight="bold" />
            {generateState.isLoading || progress !== null ? 'Thinking…' : 'Generate'}
          </button>

          {progress && (
            <AiLoadingSkeleton
              done={progress.done}
              total={progress.total}
              waitSeconds={progress.wait}
            />
          )}

          {failed.length > 0 && progress === null && (
            <div className="mt-3 rounded-control border border-border bg-surface-2 p-3">
              <p className="text-base">
                {failed.length} {failed.length === 1 ? 'word' : 'words'} did not come back.
              </p>
              <button
                type="button"
                className="btn btn-soft mt-2 w-full"
                disabled={busy}
                onClick={() => void retryFailed()}
              >
                Retry failed words
              </button>
            </div>
          )}

          {invalid.length > 0 && progress === null && (
            <div className="mt-3 rounded-control border border-border bg-surface-2 p-3">
              <p className="text-base">
                {invalid.length} {invalid.length === 1 ? 'entry' : 'entries'} failed validation.
              </p>
              <p className="mt-1 text-sm text-muted">
                Tricky words do better alone — each is resent on its own.
              </p>
              <button
                type="button"
                className="btn btn-soft mt-2 w-full"
                disabled={busy}
                onClick={() => void retryInvalid()}
              >
                Retry invalid one by one
              </button>
            </div>
          )}

          {progress === null && (
            <BatchProblems failures={failures} invalid={invalid} notices={notices} />
          )}

          {error && (
            <div role="alert" className="field-error mt-3">
              <p>{error.message}</p>
              {(error.httpStatus !== undefined ||
                error.geminiStatus !== undefined ||
                error.detail !== undefined) && (
                <details className="mt-2">
                  <summary className="cursor-pointer underline">Technical details</summary>
                  <dl className="mt-1 space-y-1 text-sm">
                    <div>
                      <dt className="inline font-semibold">httpStatus: </dt>
                      <dd className="inline">{error.httpStatus ?? '-'}</dd>
                    </div>
                    <div>
                      <dt className="inline font-semibold">geminiStatus: </dt>
                      <dd className="inline">{error.geminiStatus ?? '-'}</dd>
                    </div>
                    <div>
                      <dt className="inline font-semibold">Google&apos;s message: </dt>
                      <dd className="inline break-words">{error.detail ?? error.message}</dd>
                    </div>
                    {error.retryAfterSeconds !== undefined && (
                      <div>
                        <dt className="inline font-semibold">retryAfterSeconds: </dt>
                        <dd className="inline">{error.retryAfterSeconds}</dd>
                      </div>
                    )}
                  </dl>
                  <button
                    type="button"
                    className="btn btn-outline mt-2 px-3 py-1 text-sm"
                    onClick={() => void copyTechnical(error)}
                  >
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </details>
              )}
            </div>
          )}

          {results.length > 0 && (
            <AiResults
              words={results}
              selectable={mode === 'fill'}
              selected={selected}
              onSelect={setSelected}
              onRemove={
                isSave && !busy
                  ? (index) => {
                      setResults((prev) => prev.filter((_, i) => i !== index))
                      setSelected(0)
                    }
                  : undefined
              }
              removeLabel={(word) => `Remove ${word.lemma} from this batch`}
              contextFor={(word) => contextForWord(word.lemma) ?? cue ?? context ?? null}
            />
          )}

          {results.length > 0 && isSave && (
            <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="muted-label">If a word already exists</span>
              <select
                className="field max-w-60"
                value={duplicateMode}
                onChange={(event) =>
                  setDuplicateMode(event.target.value as 'skip' | 'add' | 'replace' | 'link')
                }
              >
                <option value="skip">Skip it</option>
                <option value="add">Add another copy</option>
                <option value="replace">Replace the existing word</option>
                <option value="link">
                  {sectionIds.length > 0 || categoryIds.length > 0
                    ? 'Use the existing word here'
                    : 'Use the existing word'}
                </option>
              </select>
            </label>
          )}

          {results.length > 0 && isSave && (sectionIds.length > 0 || categoryIds.length > 0) && (
            <p className="muted-label mt-3">
              {sectionIds.length > 0 ? (
                <>Words will also be filed into {sectionName ?? 'the current section'}.</>
              ) : (
                <>Words will also be filed into {categoryName ?? 'the current category'}.</>
              )}
            </p>
          )}

          {saveReport && (
            <div
              role="status"
              className="mt-3 rounded-control border border-border bg-surface-2 p-3"
            >
              <p className="text-base font-semibold">
                Saved {saveReport.saved} of {saveReport.total} words.
              </p>
              {saveReport.libraryFallback && (
                <p className="mt-1 text-base">
                  The section no longer exists, so those words went to your library only.
                </p>
              )}
              <ul className="mt-2 space-y-1">
                {saveReport.failed.map((entry) => (
                  <li key={entry.lemma} className="text-base">
                    {entry.lemma}: {entry.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-5 flex gap-2">
            <button
              type="button"
              className="btn btn-outline flex-1"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </button>
            {results.length > 0 &&
              (isSave ? (
                <button
                  type="button"
                  className="btn btn-primary flex-1"
                  disabled={createState.isLoading || commitState.isLoading}
                  onClick={() => void save()}
                >
                  {createState.isLoading || commitState.isLoading
                    ? 'Saving…'
                    : (saveLabel ??
                      `Save ${results.length} word${results.length === 1 ? '' : 's'}`)}
                </button>
              ) : (
                <button type="button" className="btn btn-primary flex-1" onClick={fill}>
                  Use this entry
                </button>
              ))}
          </div>
          <Toast message={toast} onExpire={() => setToast(null)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
