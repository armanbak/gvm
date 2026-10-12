import { useState } from 'react'
import { Checks, ListPlus, Sparkle, X } from '@phosphor-icons/react'
import { aiWordToWord, recombineSeparableVerb, type AiWord } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { Toast } from '../../components/ui/Toast'
import { AiDialog } from '../ai/AiDialog'
import { AiResults } from '../ai/AiResults'
import { useCreateWordMutation, useGenerateWordsMutation } from '../api/apiSlice'
import { clearQueue, dequeue, type QueueItem } from './queueSlice'
import { useVideoSection } from './useVideoSection'

interface LookedUp {
  item: QueueItem
  word: AiWord
}

/**
 * The lookup queue: words tapped in subtitles wait here until they are
 * explained one by one or all at once, then saved into the library.
 */
export function QueuePanel() {
  const dispatch = useAppDispatch()
  const queue = useAppSelector((state) => state.videoQueue)
  const [generate] = useGenerateWordsMutation()
  const [createWord] = useCreateWordMutation()
  const { resolveVideoSection } = useVideoSection()
  const [single, setSingle] = useState<{
    item: QueueItem
    sectionIds: string[]
    sectionName?: string
  } | null>(null)
  const [results, setResults] = useState<LookedUp[]>([])
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  if (queue.length === 0 && results.length === 0) return null

  function selectionFor(item: QueueItem): string {
    return recombineSeparableVerb(item.surface, item.sentence)
  }

  async function explain(item: QueueItem): Promise<void> {
    const dest = await resolveVideoSection({
      groupId: item.groupId,
      categoryId: item.categoryId,
      title: item.videoTitle ?? 'Video words',
    })
    setSingle({
      item,
      sectionIds: dest ? [dest.sectionId] : [],
      sectionName: dest?.sectionName,
    })
  }

  async function lookUpAll(): Promise<void> {
    if (busy || queue.length === 0) return
    setBusy(true)
    setStatus(null)
    const found: LookedUp[] = []
    try {
      for (const item of queue) {
        const answer = await generate({
          task: 'meaning_for_selection',
          selection: selectionFor(item),
          context: item.sentence,
        }).unwrap()
        const word = answer.words[0]
        if (word) found.push({ item, word })
      }
      setResults(found)
      if (found.length === 0) setStatus('Nothing came back. Try again.')
    } catch {
      setStatus('That did not work. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function saveAll(): Promise<void> {
    if (busy || results.length === 0) return
    setBusy(true)
    try {
      // One section per video shelf: every word files under its video's name.
      const shelves = new Map<string, { groupId: string | null; categoryId: string | null; title: string; sectionIds: string[] }>()
      for (const { item } of results) {
        const key = `${item.groupId}||${item.categoryId}||${item.videoTitle}`
        if (!shelves.has(key)) {
          shelves.set(key, {
            groupId: item.groupId,
            categoryId: item.categoryId,
            title: item.videoTitle ?? 'Video words',
            sectionIds: [],
          })
        }
      }
      for (const shelf of shelves.values()) {
        const dest = await resolveVideoSection(shelf)
        if (dest) shelf.sectionIds = [dest.sectionId]
      }
      let saved = 0
      for (const { item, word } of results) {
        const shelf = shelves.get(`${item.groupId}||${item.categoryId}||${item.videoTitle}`)
        await createWord({ word: aiWordToWord(word), sectionIds: shelf?.sectionIds ?? [] }).unwrap()
        dispatch(dequeue(item.id))
        saved += 1
      }
      setResults([])
      setStatus(saved === 1 ? 'Saved 1 word.' : `Saved ${saved} words.`)
    } catch {
      setStatus('Some words could not be saved. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card mt-4" aria-label="Lookup queue">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <ListPlus size={20} weight="bold" />
          Queue
          <span className="muted-label">{queue.length}</span>
        </h2>
        {queue.length > 0 && (
          <button
            type="button"
            className="btn btn-ghost min-h-9 px-2 text-sm"
            onClick={() => dispatch(clearQueue())}
          >
            Clear
          </button>
        )}
      </div>

      {queue.length > 0 && (
        <ul className="mt-3 space-y-2">
          {queue.map((item) => (
            <li
              key={item.id}
              className="flex min-w-0 items-center gap-2 rounded-control border border-border bg-surface-2 px-3 py-2"
            >
              <span className="min-w-0 flex-1 truncate font-semibold">{item.surface}</span>
              <button
                type="button"
                className="btn btn-ghost min-h-9 shrink-0 gap-1 px-2 text-sm"
                disabled={busy}
                onClick={() => void explain(item)}
              >
                <Sparkle size={16} weight="bold" />
                Explain
              </button>
              <button
                type="button"
                className="icon-btn h-9 w-9 shrink-0"
                aria-label={`Remove ${item.surface} from the queue`}
                onClick={() => dispatch(dequeue(item.id))}
              >
                <X size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {queue.length > 0 && (
        <button
          type="button"
          className="btn btn-primary mt-3 w-full"
          disabled={busy}
          onClick={() => void lookUpAll()}
        >
          {busy ? 'Looking up…' : `Look up all ${queue.length}`}
        </button>
      )}

      {results.length > 0 && (
        <div className="mt-4 border-t border-border pt-4">
          <AiResults words={results.map((r) => r.word)} selectable={false} selected={0} onSelect={() => {}} />
          <button
            type="button"
            className="btn btn-primary mt-3 w-full"
            disabled={busy}
            onClick={() => void saveAll()}
          >
            <Checks size={18} weight="bold" />
            {busy ? 'Saving…' : `Save ${results.length} ${results.length === 1 ? 'word' : 'words'}`}
          </button>
        </div>
      )}

      {single && (
        <AiDialog
          open
          onOpenChange={(open) => {
            if (!open) setSingle(null)
          }}
          mode="save"
          task="meaning_for_selection"
          initial={selectionFor(single.item)}
          context={single.item.sentence}
          sectionIds={single.sectionIds}
          sectionName={single.sectionName}
          saveLabel="Save to library"
          onSaved={() => {
            dispatch(dequeue(single.item.id))
            setSingle(null)
          }}
        />
      )}

      <Toast message={status} onExpire={() => setStatus(null)} />
    </section>
  )
}
