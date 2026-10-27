import { useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { BookmarkSimple, FolderSimple, X } from '@phosphor-icons/react'
import { SelectField, TextField } from '../../../components/ui/FormField'
import { useCreateLibraryVideoMutation, useListLibraryQuery } from '../../api/apiSlice'

export interface SaveVideoInput {
  videoId: string
  title: string
  channelId?: string | null
  channelTitle?: string
  thumbnailUrl?: string
  durationText?: string | null
}

interface SaveVideoDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  video: SaveVideoInput | null
  onOpenLibrary: () => void
}

function errorMessage(error: unknown): string {
  const data = (error as { data?: { error?: { message?: string } | string } } | undefined)?.data
  if (typeof data?.error === 'string') return data.error
  if (data?.error?.message) return data.error.message
  return 'The video could not be saved. Try again.'
}

/** Save the current YouTube video into a real library group, with metadata. */
export function SaveVideoDialog({
  open,
  onOpenChange,
  video,
  onOpenLibrary,
}: SaveVideoDialogProps) {
  const { data: library, isLoading } = useListLibraryQuery(undefined, { skip: !open })
  const [createVideo, createState] = useCreateLibraryVideoMutation()
  const [groupId, setGroupId] = useState('')
  const [title, setTitle] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const groups = library?.groups ?? []

  useEffect(() => {
    if (!open) return
    setTitle(video?.title.slice(0, 120) ?? '')
    setStatus(null)
    setGroupId((current) => current || library?.groups[0]?.id || '')
  }, [open, video, library])

  async function save(): Promise<void> {
    if (!video || !groupId || !title.trim()) return
    setStatus(null)
    try {
      await createVideo({
        groupId,
        videoId: video.videoId,
        title: title.trim(),
        thumbnailUrl: video.thumbnailUrl,
        channelId: video.channelId,
        channelTitle: video.channelTitle,
        durationText: video.durationText,
      }).unwrap()
      onOpenChange(false)
    } catch (error) {
      setStatus(errorMessage(error))
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-label="Save video"
          className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(480px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-border bg-surface p-5 shadow-card focus:outline-none"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="flex items-center gap-2 text-lg font-bold">
                <BookmarkSimple size={20} weight="bold" />
                Save to library
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-muted">
                The video gets a real library row. Learned words from it file under the title you
                choose here.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" className="icon-btn h-9 w-9 shrink-0" aria-label="Close">
                <X size={18} weight="bold" />
              </button>
            </Dialog.Close>
          </div>

          {isLoading && <p className="mt-4 text-sm text-muted">Loading your groups…</p>}

          {!isLoading && groups.length === 0 && (
            <div className="mt-4 rounded-2xl border border-dashed border-border bg-surface-2 p-4 text-sm">
              <p className="flex items-center gap-2 font-semibold">
                <FolderSimple size={18} weight="duotone" />
                No video groups yet
              </p>
              <p className="mt-1 text-muted">
                Create a group in the Library first, then save videos into it.
              </p>
              <button
                type="button"
                className="btn btn-primary mt-3 min-h-9 px-3 text-sm"
                onClick={() => {
                  onOpenChange(false)
                  onOpenLibrary()
                }}
              >
                Open Library
              </button>
            </div>
          )}

          {groups.length > 0 && (
            <div className="mt-4 space-y-3">
              <TextField
                label="Video title"
                value={title}
                onChange={(value) => setTitle(value.slice(0, 120))}
              />
              <SelectField
                label="Video group"
                value={groupId}
                options={groups.map((group) => ({ value: group.id, label: group.name }))}
                onChange={setGroupId}
              />
              <button
                type="button"
                className="btn btn-primary w-full"
                disabled={createState.isLoading || !groupId || !title.trim()}
                onClick={() => void save()}
              >
                <BookmarkSimple size={18} weight="bold" />
                {createState.isLoading ? 'Saving…' : 'Save video'}
              </button>
            </div>
          )}

          {status && (
            <p role="alert" className="mt-3 text-sm text-danger">
              {status}
            </p>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
