import { useState } from 'react'
import { Check, PencilSimple, Play, Plus, Trash, X } from '@phosphor-icons/react'
import type { LibraryVideo, VideoGroup } from '@wortschatz/shared'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { SelectField, TextField } from '../../components/ui/FormField'
import { Spinner } from '../../components/ui/Spinner'
import { parseVideoLink } from '../../lib/captions'
import {
  useCreateLibraryVideoMutation,
  useCreateVideoGroupMutation,
  useDeleteLibraryVideoMutation,
  useDeleteVideoGroupMutation,
  useLazyGetCaptionsQuery,
  useListLibraryQuery,
  useRenameVideoGroupMutation,
  useUpdateLibraryVideoMutation,
} from '../api/apiSlice'

interface VideoLibraryProps {
  onPlay: (video: LibraryVideo, categoryId: string) => void
}

/**
 * The Watch library: named groups (each backed by a real category) holding
 * YouTube videos with user-chosen names. Videos play in the Player tab;
 * words learned from them file into a section named after the video.
 */
export function VideoLibrary({ onPlay }: VideoLibraryProps) {
  const { data, isLoading, error } = useListLibraryQuery()
  const [createGroup, createGroupState] = useCreateVideoGroupMutation()
  const [renameGroup] = useRenameVideoGroupMutation()
  const [deleteGroup] = useDeleteVideoGroupMutation()
  const [createVideo, createVideoState] = useCreateLibraryVideoMutation()
  const [updateVideo] = useUpdateLibraryVideoMutation()
  const [deleteVideo] = useDeleteLibraryVideoMutation()
  const [fetchCaptions, captionsState] = useLazyGetCaptionsQuery()

  const [newGroupName, setNewGroupName] = useState('')
  const [groupError, setGroupError] = useState<string | null>(null)
  const [editingGroup, setEditingGroup] = useState<{ id: string; name: string } | null>(null)
  const [deletingGroup, setDeletingGroup] = useState<VideoGroup | null>(null)

  const [link, setLink] = useState('')
  const [targetGroupId, setTargetGroupId] = useState('')
  const [videoTitle, setVideoTitle] = useState('')
  const [videoError, setVideoError] = useState<string | null>(null)
  const [editingVideo, setEditingVideo] = useState<{ id: string; title: string } | null>(null)
  const [movingVideo, setMovingVideo] = useState<{ id: string; groupId: string } | null>(null)
  const [deletingVideo, setDeletingVideo] = useState<LibraryVideo | null>(null)

  const groups = data?.groups ?? []
  const busy = createGroupState.isLoading || createVideoState.isLoading || captionsState.isFetching

  async function addGroup(): Promise<void> {
    const name = newGroupName.trim()
    if (!name) return
    setGroupError(null)
    try {
      await createGroup({ name }).unwrap()
      setNewGroupName('')
    } catch {
      setGroupError('That group could not be created. Try again.')
    }
  }

  async function addVideo(): Promise<void> {
    const parsed = parseVideoLink(link)
    if (parsed.kind !== 'video') {
      setVideoError('Paste a YouTube video link — playlists open in the Player tab.')
      return
    }
    if (!targetGroupId || !groups.some((group) => group.id === targetGroupId)) {
      setVideoError('Pick a group for this video first.')
      return
    }
    setVideoError(null)
    try {
      let title = videoTitle.trim()
      if (!title) {
        const captions = await fetchCaptions(parsed.videoId).unwrap()
        title = captions.title
      }
      await createVideo({ groupId: targetGroupId, videoId: parsed.videoId, title }).unwrap()
      setLink('')
      setVideoTitle('')
    } catch {
      setVideoError('That video could not be added. Check the link and try again.')
    }
  }

  if (isLoading) {
    return (
      <div className="card mt-3 flex justify-center py-10">
        <Spinner size={28} />
      </div>
    )
  }

  return (
    <div className="mt-3 space-y-3">
      {error && (
        <div className="card" role="alert">
          <p className="text-md font-semibold">Your videos could not be loaded.</p>
          <p className="mt-1 text-base text-muted">
            Check your connection and try again — you can still create groups below.
          </p>
        </div>
      )}
      <section className="card" aria-label="Add a group">
        <p className="muted-label">New group</p>
        <div className="mt-2 flex gap-2">
          <div className="min-w-0 flex-1">
            <TextField
              label="Group name"
              value={newGroupName}
              maxLength={60}
              placeholder="e.g. Nachrichten"
              onChange={setNewGroupName}
            />
          </div>
          <button
            type="button"
            className="btn btn-outline shrink-0 self-end"
            disabled={!newGroupName.trim() || createGroupState.isLoading}
            onClick={() => void addGroup()}
          >
            <Plus size={18} weight="bold" />
            Add
          </button>
        </div>
        <p className="mt-2 text-sm text-muted">
          Creating a group also creates a matching category — learned words file into
          it automatically.
        </p>
        {groupError && (
          <p role="alert" className="mt-2 text-base text-danger">
            {groupError}
          </p>
        )}
      </section>

      <section className="card" aria-label="Add a video">
        <p className="muted-label">New video</p>
        <div className="mt-2 space-y-2">
          <TextField
            label="YouTube link"
            value={link}
            placeholder="Paste a video URL…"
            onChange={setLink}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <SelectField
              label="Group"
              value={targetGroupId}
              options={[
                { value: '', label: groups.length > 0 ? 'Pick a group' : 'Create a group first' },
                ...groups.map((group) => ({ value: group.id, label: group.name })),
              ]}
              onChange={setTargetGroupId}
            />
            <TextField
              label="Name (optional)"
              value={videoTitle}
              maxLength={120}
              placeholder="Defaults to the YouTube title"
              onChange={setVideoTitle}
            />
          </div>
          <button
            type="button"
            className="btn btn-primary w-full"
            disabled={busy || !link.trim()}
            onClick={() => void addVideo()}
          >
            <Plus size={18} weight="bold" />
            {captionsState.isFetching ? 'Reading the title…' : 'Save video'}
          </button>
        </div>
        {videoError && (
          <p role="alert" className="mt-2 text-base text-danger">
            {videoError}
          </p>
        )}
      </section>

      {!error && groups.length === 0 && (
        <p className="text-base text-muted">
          No groups yet. Create one above, then save videos into it.
        </p>
      )}

      {groups.map((group) => (
        <section key={group.id} className="card" aria-label={`Group ${group.name}`}>
          <div className="flex items-center gap-2">
            {editingGroup?.id === group.id ? (
              <>
                <div className="min-w-0 flex-1">
                  <TextField
                    label="Group name"
                    value={editingGroup.name}
                    maxLength={60}
                    onChange={(name) => setEditingGroup({ id: group.id, name })}
                  />
                </div>
                <button
                  type="button"
                  className="icon-btn h-9 w-9 shrink-0 self-end"
                  aria-label={`Save group name`}
                  disabled={!editingGroup.name.trim()}
                  onClick={() => {
                    const name = editingGroup.name.trim()
                    setEditingGroup(null)
                    if (name !== group.name) void renameGroup({ id: group.id, name })
                  }}
                >
                  <Check size={18} weight="bold" />
                </button>
                <button
                  type="button"
                  className="icon-btn h-9 w-9 shrink-0 self-end"
                  aria-label="Cancel rename"
                  onClick={() => setEditingGroup(null)}
                >
                  <X size={18} />
                </button>
              </>
            ) : (
              <>
                <h2 className="min-w-0 flex-1 truncate text-lg font-bold">{group.name}</h2>
                <span className="muted-label shrink-0">
                  {group.videos.length} {group.videos.length === 1 ? 'video' : 'videos'}
                </span>
                <button
                  type="button"
                  className="icon-btn h-9 w-9 shrink-0"
                  aria-label={`Rename group ${group.name}`}
                  onClick={() => setEditingGroup({ id: group.id, name: group.name })}
                >
                  <PencilSimple size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn h-9 w-9 shrink-0"
                  aria-label={`Delete group ${group.name}`}
                  onClick={() => setDeletingGroup(group)}
                >
                  <Trash size={16} />
                </button>
              </>
            )}
          </div>

          {group.videos.length > 0 && (
            <ul className="mt-3 space-y-2">
              {group.videos.map((video) =>
                movingVideo?.id === video.id ? (
                  <li
                    key={video.id}
                    className="flex min-w-0 items-center gap-2 rounded-control border border-border bg-surface-2 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <SelectField
                        label={`Move ${video.title} to`}
                        value={movingVideo.groupId}
                        options={groups.map((target) => ({ value: target.id, label: target.name }))}
                        onChange={(groupId) => setMovingVideo({ id: video.id, groupId })}
                      />
                    </div>
                    <button
                      type="button"
                      className="icon-btn h-9 w-9 shrink-0 self-end"
                      aria-label={`Confirm move of ${video.title}`}
                      onClick={() => {
                        const target = movingVideo.groupId
                        setMovingVideo(null)
                        if (target !== video.groupId) {
                          void updateVideo({ id: video.id, groupId: target })
                        }
                      }}
                    >
                      <Check size={18} weight="bold" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn h-9 w-9 shrink-0 self-end"
                      aria-label="Cancel move"
                      onClick={() => setMovingVideo(null)}
                    >
                      <X size={18} />
                    </button>
                  </li>
                ) : editingVideo?.id === video.id ? (
                  <li
                    key={video.id}
                    className="flex min-w-0 items-center gap-2 rounded-control border border-border bg-surface-2 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <TextField
                        label="Video name"
                        value={editingVideo.title}
                        maxLength={120}
                        onChange={(title) => setEditingVideo({ id: video.id, title })}
                      />
                    </div>
                    <button
                      type="button"
                      className="icon-btn h-9 w-9 shrink-0 self-end"
                      aria-label="Save video name"
                      disabled={!editingVideo.title.trim()}
                      onClick={() => {
                        const title = editingVideo.title.trim()
                        setEditingVideo(null)
                        if (title !== video.title) void updateVideo({ id: video.id, title })
                      }}
                    >
                      <Check size={18} weight="bold" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn h-9 w-9 shrink-0 self-end"
                      aria-label="Cancel rename"
                      onClick={() => setEditingVideo(null)}
                    >
                      <X size={18} />
                    </button>
                  </li>
                ) : (
                  <li
                    key={video.id}
                    className="flex min-w-0 items-center gap-2 rounded-control border border-border bg-surface-2 px-3 py-2"
                  >
                    <button
                      type="button"
                      className="icon-btn h-9 w-9 shrink-0"
                      aria-label={`Play ${video.title}`}
                      onClick={() => onPlay(video, group.categoryId)}
                    >
                      <Play size={18} weight="fill" />
                    </button>
                    <span className="min-w-0 flex-1 truncate font-semibold">{video.title}</span>
                    <button
                      type="button"
                      className="btn btn-ghost min-h-9 shrink-0 px-2 text-sm"
                      onClick={() => setMovingVideo({ id: video.id, groupId: group.id })}
                    >
                      Move
                    </button>
                    <button
                      type="button"
                      className="icon-btn h-9 w-9 shrink-0"
                      aria-label={`Rename ${video.title}`}
                      onClick={() => setEditingVideo({ id: video.id, title: video.title })}
                    >
                      <PencilSimple size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn h-9 w-9 shrink-0"
                      aria-label={`Remove ${video.title}`}
                      onClick={() => setDeletingVideo(video)}
                    >
                      <Trash size={16} />
                    </button>
                  </li>
                ),
              )}
            </ul>
          )}
        </section>
      ))}

      <ConfirmDialog
        open={deletingGroup !== null}
        title={deletingGroup ? `Delete group ${deletingGroup.name}?` : ''}
        description="Its category goes away too; learned words stay in your library."
        confirmLabel="Delete"
        onOpenChange={(open) => {
          if (!open) setDeletingGroup(null)
        }}
        onConfirm={() => {
          if (deletingGroup) void deleteGroup(deletingGroup.id)
          setDeletingGroup(null)
        }}
      />

      <ConfirmDialog
        open={deletingVideo !== null}
        title={deletingVideo ? `Remove ${deletingVideo.title}?` : ''}
        description="The video leaves your library. Words you learned from it stay."
        confirmLabel="Remove"
        onOpenChange={(open) => {
          if (!open) setDeletingVideo(null)
        }}
        onConfirm={() => {
          if (deletingVideo) void deleteVideo(deletingVideo.id)
          setDeletingVideo(null)
        }}
      />
    </div>
  )
}
