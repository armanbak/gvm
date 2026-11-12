import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import * as Dialog from '@radix-ui/react-dialog'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  CaretDown,
  Check,
  FolderPlus,
  PencilSimple,
  Play,
  Plus,
  Trash,
  VideoCamera,
  X,
} from '@phosphor-icons/react'
import type { LibraryVideo, VideoGroup } from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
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
import { formatSeconds } from './watch/cards'

interface VideoLibraryProps {
  onPlay: (video: LibraryVideo, categoryId: string) => void
}

const FAB_STORAGE_KEY = 'wortschatz.videoFab.v1'
const COLLAPSED_STORAGE_KEY = 'wortschatz.videoCollapsed.v1'
const TAP_SLOP_PX = 10
const EDGE_PX = 16
const FAB_PX = 56

interface FabSpot {
  side: 'left' | 'right'
  bottom: number
}

function loadSpot(): FabSpot | null {
  try {
    const raw = localStorage.getItem(FAB_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<FabSpot>
    if ((parsed.side === 'left' || parsed.side === 'right') && typeof parsed.bottom === 'number') {
      return { side: parsed.side, bottom: parsed.bottom }
    }
    return null
  } catch {
    return null
  }
}

function clampBottom(bottom: number): number {
  const max = Math.max(EDGE_PX, window.innerHeight - EDGE_PX - FAB_PX)
  return Math.min(Math.max(bottom, EDGE_PX), max)
}

function loadCollapsed(): Set<string> {
  try {
    const raw = localStorage.getItem(COLLAPSED_STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((id): id is string => typeof id === 'string'))
  } catch {
    return new Set()
  }
}

/**
 * The Watch library: named groups (each backed by a real category) holding
 * YouTube videos with user-chosen names. Videos play in the Player tab;
 * words learned from them file into a section named after the video.
 *
 * Adding goes through a draggable + button (like the word library): it opens
 * Add group / Add video forms. Groups start collapsed and remember their
 * collapsed state per device.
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

  // Which add form the FAB opened. Both stay hidden until the + menu picks one.
  const [formOpen, setFormOpen] = useState<'group' | 'video' | null>(null)
  // Collapsed group ids. New groups start collapsed for a cleaner list.
  const [collapsed, setCollapsed] = useState<Set<string>>(() => loadCollapsed())
  const collapsedInitRef = useRef(false)

  const groups = data?.groups ?? []
  const busy = createGroupState.isLoading || createVideoState.isLoading || captionsState.isFetching

  // New groups arrive collapsed; removed groups drop out of the stored set.
  useEffect(() => {
    if (!data) return
    setCollapsed((prev) => {
      const ids = new Set(data.groups.map((group) => group.id))
      let changed = false
      const next = new Set(prev)
      for (const id of ids) {
        if (!collapsedInitRef.current || !prev.has(id)) {
          // First load: everything collapsed. Later: unknown ids collapse too.
          if (!next.has(id)) {
            next.add(id)
            changed = true
          }
        }
      }
      for (const id of [...next]) {
        if (!ids.has(id)) {
          next.delete(id)
          changed = true
        }
      }
      collapsedInitRef.current = true
      return changed ? next : prev
    })
  }, [data])

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify([...collapsed]))
    } catch {
      /* private mode: collapse state simply does not survive a refresh */
    }
  }, [collapsed])

  function toggleGroup(id: string): void {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function addGroup(): Promise<void> {
    const name = newGroupName.trim()
    if (!name) return
    setGroupError(null)
    try {
      const result = await createGroup({ name }).unwrap()
      setNewGroupName('')
      setFormOpen(null)
      // The fresh group arrives collapsed via the effect above; open it so
      // the user sees where videos land.
      setCollapsed((prev) => {
        const next = new Set(prev)
        next.delete(result.group.id)
        return next
      })
    } catch {
      setGroupError('That group could not be created. Try again.')
    }
  }

  async function addVideo(): Promise<void> {
    const parsed = parseVideoLink(link)
    if (parsed.kind !== 'video') {
      setVideoError('Paste a YouTube video link — playlists open in the Playlists tab.')
      return
    }
    if (!targetGroupId || !groups.some((group) => group.id === targetGroupId)) {
      setVideoError('Pick a group for this video first.')
      return
    }
    setVideoError(null)
    try {
      let title = videoTitle.trim()
      let meta: {
        thumbnailUrl: string
        channelId: string | null
        channelTitle: string
        durationText: string | null
      } | null = null
      try {
        // One public request also fills the card's photo, channel and duration.
        const captions = await fetchCaptions(parsed.videoId).unwrap()
        if (!title) title = captions.title
        if (captions.meta) {
          meta = {
            thumbnailUrl: captions.meta.thumbnailUrl,
            channelId: captions.meta.channelId,
            channelTitle: captions.meta.channelTitle,
            durationText: captions.meta.durationSeconds
              ? formatSeconds(captions.meta.durationSeconds)
              : null,
          }
        }
      } catch {
        // A video without German captions can still be saved under its own name.
        if (!title) {
          setVideoError('No German captions were found. Type a name, then save again.')
          return
        }
      }
      await createVideo({
        groupId: targetGroupId,
        videoId: parsed.videoId,
        title,
        ...(meta ?? {}),
      }).unwrap()
      setLink('')
      setVideoTitle('')
      setFormOpen(null)
      // Make sure the target group is open so the new video is visible.
      setCollapsed((prev) => {
        const next = new Set(prev)
        next.delete(targetGroupId)
        return next
      })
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
    <div className="mt-3 space-y-3 pb-24">
      {error && (
        <div className="card" role="alert">
          <p className="text-md font-semibold">Your videos could not be loaded.</p>
          <p className="mt-1 text-base text-muted">
            Check your connection and try again — you can still create groups with the + button.
          </p>
        </div>
      )}
      <Dialog.Root
        open={formOpen === 'group'}
        onOpenChange={(open) => {
          if (!open) {
            setFormOpen(null)
            setGroupError(null)
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
          <Dialog.Content
            aria-label="Add a group"
            className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(480px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-card border border-border bg-surface p-5 shadow-card focus:outline-none"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <Dialog.Title className="text-lg font-bold">New group</Dialog.Title>
                <Dialog.Description className="mt-1 text-base text-muted">
                  Creating a group also creates a matching category — learned words file into it
                  automatically.
                </Dialog.Description>
              </div>
              <button
                type="button"
                className="icon-btn h-9 w-9 shrink-0"
                aria-label="Close"
                onClick={() => {
                  setFormOpen(null)
                  setGroupError(null)
                }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="mt-4 flex gap-2">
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
            {groupError && (
              <p role="alert" className="mt-2 text-base text-danger">
                {groupError}
              </p>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root
        open={formOpen === 'video'}
        onOpenChange={(open) => {
          if (!open) {
            setFormOpen(null)
            setVideoError(null)
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
          <Dialog.Content
            aria-label="Add a video"
            className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(480px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-card border border-border bg-surface p-5 shadow-card focus:outline-none"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <Dialog.Title className="text-lg font-bold">New video</Dialog.Title>
                <Dialog.Description className="mt-1 text-base text-muted">
                  Save a YouTube video into one of your groups.
                </Dialog.Description>
              </div>
              <button
                type="button"
                className="icon-btn h-9 w-9 shrink-0"
                aria-label="Close"
                onClick={() => {
                  setFormOpen(null)
                  setVideoError(null)
                }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="mt-4 space-y-2">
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
                    {
                      value: '',
                      label: groups.length > 0 ? 'Pick a group' : 'Create a group first',
                    },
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
                {captionsState.isFetching ? 'Reading video details…' : 'Save video'}
              </button>
            </div>
            {videoError && (
              <p role="alert" className="mt-2 text-base text-danger">
                {videoError}
              </p>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {!error && groups.length === 0 && formOpen === null && (
        <p className="text-base text-muted">
          No groups yet. Tap + to create a group, then save videos into it.
        </p>
      )}

      {groups.map((group) => {
        const isCollapsed = collapsed.has(group.id)
        return (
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
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    aria-expanded={!isCollapsed}
                    aria-label={`${isCollapsed ? 'Show' : 'Hide'} videos of ${group.name}`}
                    onClick={() => toggleGroup(group.id)}
                  >
                    <CaretDown
                      size={18}
                      weight="bold"
                      className={`shrink-0 transition-transform ${isCollapsed ? '-rotate-90' : ''}`}
                    />
                    <span className="min-w-0 flex-1 truncate text-lg font-bold">{group.name}</span>
                  </button>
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

            {!isCollapsed && group.videos.length > 0 && (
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
                          options={groups.map((target) => ({
                            value: target.id,
                            label: target.name,
                          }))}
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
                      className="group flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-surface-2/60 p-2 transition-colors hover:border-accent/40"
                    >
                      <button
                        type="button"
                        className="relative w-[132px] shrink-0 overflow-hidden rounded-xl bg-surface-2 text-left sm:w-[168px]"
                        aria-label={`Play ${video.title}`}
                        onClick={() => onPlay(video, group.categoryId)}
                      >
                        <img
                          src={
                            video.thumbnailUrl ??
                            `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`
                          }
                          alt=""
                          loading="lazy"
                          className="aspect-video w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                          onError={(event) => {
                            event.currentTarget.style.display = 'none'
                          }}
                        />
                        <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-opacity group-hover:bg-black/25 group-hover:opacity-100">
                          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm">
                            <Play size={16} weight="fill" />
                          </span>
                        </span>
                        {video.durationText && (
                          <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {video.durationText}
                          </span>
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          className="line-clamp-2 text-left text-sm font-semibold leading-snug hover:text-accent-strong"
                          onClick={() => onPlay(video, group.categoryId)}
                          title={video.title}
                        >
                          {video.title}
                        </button>
                        <p className="mt-1 truncate text-xs text-muted">
                          {video.channelTitle || 'Saved YouTube video'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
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
                      </div>
                    </li>
                  ),
                )}
              </ul>
            )}
          </section>
        )
      })}

      <VideoLibraryFab
        onAddGroup={() => setFormOpen('group')}
        onAddVideo={() => setFormOpen('video')}
      />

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

function VideoLibraryFab({
  onAddGroup,
  onAddVideo,
}: {
  onAddGroup: () => void
  onAddVideo: () => void
}) {
  const locked = useAppSelector((state) => state.settings.fabLocked)
  const reduceMotion = useReducedMotion() ?? false
  const [open, setOpen] = useState(false)
  // Read the saved spot during the first render so the button never starts in
  // the default corner and then jumps to where the reader left it.
  const [spot, setSpot] = useState<FabSpot | null>(() => loadSpot())
  const containerRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ startX: number; startY: number; startBottom: number } | null>(null)
  const tapHandledRef = useRef(false)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    const onResize = () =>
      setSpot((prev) => (prev ? { ...prev, bottom: clampBottom(prev.bottom) } : prev))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open])

  function persist(next: FabSpot): void {
    setSpot(next)
    try {
      localStorage.setItem(FAB_STORAGE_KEY, JSON.stringify(next))
    } catch {
      /* private mode */
    }
  }

  function onPointerDown(event: React.PointerEvent): void {
    if (locked || open) return
    const rect = event.currentTarget.getBoundingClientRect()
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      startBottom: spot ? spot.bottom : window.innerHeight - rect.bottom,
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      /* jsdom */
    }
  }

  function onPointerMove(event: React.PointerEvent): void {
    const drag = dragRef.current
    if (!drag || locked) return
    const moved = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY)
    if (moved <= TAP_SLOP_PX) return
    setDragging(true)
    setOpen(false)
    setSpot({
      side: spot?.side ?? 'right',
      bottom: clampBottom(drag.startBottom - (event.clientY - drag.startY)),
    })
  }

  function endDrag(event: React.PointerEvent, cancelled: boolean): void {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag || locked) return
    const moved = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY)
    if (!cancelled && moved <= TAP_SLOP_PX) {
      tapHandledRef.current = true
      setOpen((value) => !value)
      setDragging(false)
      return
    }
    persist({
      side: event.clientX < window.innerWidth / 2 ? 'left' : 'right',
      bottom: clampBottom(drag.startBottom - (event.clientY - drag.startY)),
    })
    setDragging(false)
  }

  const spring = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 480, damping: 34 }

  const actions = [
    {
      key: 'group',
      label: 'Add group',
      icon: <FolderPlus size={20} weight="bold" />,
      onClick: () => {
        setOpen(false)
        onAddGroup()
      },
    },
    {
      key: 'video',
      label: 'Add video',
      icon: <VideoCamera size={20} />,
      onClick: () => {
        setOpen(false)
        onAddVideo()
      },
    },
  ]

  // Portal to the body so the route entrance transform cannot make the fixed
  // button travel with the page before it settles.
  return createPortal(
    <motion.div
      ref={containerRef}
      className={[
        'fixed z-30 flex flex-col-reverse items-end gap-2',
        locked || !spot
          ? 'bottom-[calc(var(--bottom-nav-h)+24px)] right-4 md:bottom-8 md:right-6'
          : '',
      ].join(' ')}
      style={
        !locked && spot
          ? {
              bottom: spot.bottom,
              [spot.side === 'left' ? 'left' : 'right']: EDGE_PX,
              transition:
                dragging || reduceMotion
                  ? undefined
                  : 'bottom 0.25s ease-out, left 0.25s ease-out, right 0.25s ease-out',
            }
          : undefined
      }
      animate={dragging && !reduceMotion ? { scale: 1.08 } : { scale: 1 }}
      transition={spring}
    >
      <motion.button
        type="button"
        aria-label={open ? 'Close video actions' : 'Add group or video'}
        aria-expanded={open}
        aria-haspopup="menu"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => endDrag(event, false)}
        onPointerCancel={(event) => endDrag(event, true)}
        onClick={() => {
          if (tapHandledRef.current) {
            tapHandledRef.current = false
            return
          }
          setOpen((value) => !value)
        }}
        whileTap={reduceMotion ? undefined : { scale: 0.92 }}
        style={locked ? undefined : { touchAction: 'none' }}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-on-accent shadow-card transition-colors hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <motion.span animate={{ rotate: open ? 45 : 0 }} transition={spring}>
          <Plus size={26} weight="bold" />
        </motion.span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.ul
            initial="hidden"
            animate="show"
            exit="hidden"
            variants={{
              hidden: {},
              show: { transition: { staggerChildren: reduceMotion ? 0 : 0.05 } },
            }}
            className="flex flex-col-reverse items-end gap-2"
            aria-label="Video library actions"
          >
            {actions.map((action) => (
              <motion.li
                key={action.key}
                variants={{
                  hidden: { opacity: 0, y: reduceMotion ? 0 : 12, scale: 0.9 },
                  show: { opacity: 1, y: 0, scale: 1, transition: spring },
                }}
              >
                <button
                  type="button"
                  onClick={action.onClick}
                  className="flex items-center gap-2 rounded-full border border-border bg-surface py-2.5 pl-4 pr-5 text-md font-semibold shadow-card hover:border-accent"
                >
                  {action.icon}
                  {action.label}
                </button>
              </motion.li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </motion.div>,
    document.body,
  )
}
