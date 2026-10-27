import { useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { CheckCircle, List, MagnifyingGlass, Plus, X } from '@phosphor-icons/react'
import { SelectField } from '../../../components/ui/FormField'
import { Spinner } from '../../../components/ui/Spinner'
import { parsePlaylistLink } from '../../../lib/captions'
import {
  useLazyGetPlaylistQuery,
  useListLibraryQuery,
  useSavePlaylistMutation,
} from '../../api/apiSlice'

interface PlaylistPreview {
  playlistId: string
  title: string
  thumbnailUrl: string | null
  channelId: string | null
  channelTitle: string
  videoCountText: string | null
}

interface AddPlaylistDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  savedPlaylistIds: Set<string>
  onOpenPlaylist: (playlistId: string) => void
}

/**
 * Save a public playlist with its real photo and channel metadata. Previewing
 * first means the library never fills up with mystery rows.
 */
export function AddPlaylistDialog({
  open,
  onOpenChange,
  savedPlaylistIds,
  onOpenPlaylist,
}: AddPlaylistDialogProps) {
  const [link, setLink] = useState('')
  const [preview, setPreview] = useState<PlaylistPreview | null>(null)
  const [groupId, setGroupId] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [fetchPlaylist, fetchState] = useLazyGetPlaylistQuery()
  const [savePlaylist, saveState] = useSavePlaylistMutation()
  const { data: library, isLoading: libraryLoading } = useListLibraryQuery(undefined, {
    skip: !open,
  })
  const groups = library?.groups ?? []
  const alreadySaved = preview ? savedPlaylistIds.has(preview.playlistId) : false

  useEffect(() => {
    if (open) return
    setLink('')
    setPreview(null)
    setGroupId('')
    setStatus(null)
  }, [open])

  async function previewPlaylist(): Promise<void> {
    const playlistId = parsePlaylistLink(link)
    setStatus(null)
    setPreview(null)
    if (!playlistId) {
      setStatus('Paste a YouTube playlist link, or a watch link that contains a list.')
      return
    }
    try {
      const page = await fetchPlaylist({ id: playlistId, limit: 1 }).unwrap()
      const first = page.videos[0]
      setPreview({
        playlistId,
        title: page.title?.trim() || first?.title || 'YouTube playlist',
        thumbnailUrl: page.thumbnailUrl ?? first?.thumbnailUrl ?? null,
        channelId: page.channelId ?? first?.channelId ?? null,
        channelTitle: page.channelTitle ?? first?.channelTitle ?? '',
        videoCountText: page.videoCountText ?? null,
      })
    } catch {
      setStatus('That playlist could not be read. Check the link and try again.')
    }
  }

  async function save(): Promise<void> {
    if (!preview) return
    setStatus(null)
    try {
      await savePlaylist({
        playlistId: preview.playlistId,
        title: preview.title,
        groupId: groupId || undefined,
        groupName: groupId ? undefined : preview.title,
        thumbnailUrl: preview.thumbnailUrl ?? undefined,
        channelId: preview.channelId ?? undefined,
        channelTitle: preview.channelTitle || undefined,
        videoCountText: preview.videoCountText ?? undefined,
      }).unwrap()
      onOpenChange(false)
      onOpenPlaylist(preview.playlistId)
    } catch {
      setStatus('That playlist could not be saved. Try again in a moment.')
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-label="Add playlist"
          className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(560px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-border bg-surface p-5 shadow-card focus:outline-none"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="flex items-center gap-2 text-lg font-bold">
                <List size={20} weight="bold" />
                Add a playlist
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-muted">
                Paste a public YouTube playlist. We fetch its photo, title, channel and video count
                before saving it to your library.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" className="icon-btn h-9 w-9 shrink-0" aria-label="Close">
                <X size={18} weight="bold" />
              </button>
            </Dialog.Close>
          </div>

          <form
            className="mt-4 flex flex-col gap-2 sm:flex-row"
            onSubmit={(event) => {
              event.preventDefault()
              void previewPlaylist()
            }}
          >
            <label className="min-w-0 flex-1">
              <span className="sr-only">Playlist link</span>
              <input
                className="field"
                value={link}
                onChange={(event) => setLink(event.target.value)}
                placeholder="https://youtube.com/playlist?list=PL…"
                aria-label="Playlist link"
              />
            </label>
            <button
              type="submit"
              className="btn btn-primary shrink-0"
              disabled={fetchState.isFetching || !link.trim()}
            >
              {fetchState.isFetching ? (
                <>
                  <Spinner size={16} />
                  Reading…
                </>
              ) : (
                <>
                  <MagnifyingGlass size={16} weight="bold" />
                  Preview
                </>
              )}
            </button>
          </form>

          {preview && (
            <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
              <div className="relative aspect-video overflow-hidden bg-surface-2">
                {preview.thumbnailUrl ? (
                  <img
                    src={preview.thumbnailUrl}
                    alt=""
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-muted">
                    <List size={42} weight="duotone" />
                  </span>
                )}
                <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
                <span className="absolute inset-x-0 bottom-0 block p-4 text-white">
                  <span className="line-clamp-2 block text-base font-bold leading-snug">
                    {preview.title}
                  </span>
                  <span className="mt-1 block truncate text-xs text-white/75">
                    {[preview.channelTitle, preview.videoCountText].filter(Boolean).join(' · ') ||
                      'Public YouTube playlist'}
                  </span>
                </span>
                {alreadySaved && (
                  <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-emerald-700 shadow-sm">
                    <CheckCircle size={13} weight="fill" />
                    Saved
                  </span>
                )}
              </div>
              <div className="space-y-3 p-3.5">
                <SelectField
                  label="Library group"
                  value={groupId}
                  options={[
                    { value: '', label: 'Create a new group for this playlist' },
                    ...groups.map((group) => ({ value: group.id, label: group.name })),
                  ]}
                  onChange={setGroupId}
                />
                <p className="text-xs text-muted">
                  {libraryLoading
                    ? 'Loading your groups…'
                    : groupId
                      ? 'The playlist is linked to the selected group.'
                      : 'A new library group named after the playlist is created automatically.'}
                </p>
              </div>
            </div>
          )}

          {status && (
            <p role="alert" className="mt-3 text-sm text-danger">
              {status}
            </p>
          )}

          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Dialog.Close asChild>
              <button type="button" className="btn btn-outline">
                Cancel
              </button>
            </Dialog.Close>
            {preview && alreadySaved ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  onOpenChange(false)
                  onOpenPlaylist(preview.playlistId)
                }}
              >
                Open saved playlist
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!preview || saveState.isLoading}
                onClick={() => void save()}
              >
                <Plus size={17} weight="bold" />
                {saveState.isLoading ? 'Saving…' : 'Save playlist'}
              </button>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
