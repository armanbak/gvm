import { useEffect, useMemo, useState } from 'react'
import { BookmarkSimple, Check, Plus } from '@phosphor-icons/react'
import type { PlaylistVideo } from '@wortschatz/shared'
import { SelectField, TextField } from '../../components/ui/FormField'
import { Spinner } from '../../components/ui/Spinner'
import {
  useDeletePlaylistMutation,
  useImportPlaylistVideosMutation,
  useLazyGetPlaylistQuery,
  useListLibraryQuery,
  useListPlaylistsQuery,
  useSavePlaylistMutation,
} from '../api/apiSlice'

interface PlaylistPanelProps {
  playlistId: string
  onPlay: (videoId: string, title: string) => void
}

const PAGE_SIZE = 25

/**
 * A browsable YouTube playlist: searchable, paginated ("Load more" appends),
 * savable as a library object, and selectively importable into a video group.
 * Videos stay ephemeral until imported, so huge playlists never flood the db.
 */
export function PlaylistPanel({ playlistId, onPlay }: PlaylistPanelProps) {
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [videos, setVideos] = useState<PlaylistVideo[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [remoteTitle, setRemoteTitle] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [targetGroupId, setTargetGroupId] = useState('')
  const [status, setStatus] = useState<string | null>(null)

  const [fetchPage, pageState] = useLazyGetPlaylistQuery()
  const { data: library } = useListLibraryQuery()
  const { data: savedData } = useListPlaylistsQuery()
  const [savePlaylist, saveState] = useSavePlaylistMutation()
  const [importVideos, importState] = useImportPlaylistVideosMutation()
  const [deletePlaylist] = useDeletePlaylistMutation()

  const groups = library?.groups ?? []
  const saved = savedData?.playlists.find((p) => p.playlistId === playlistId) ?? null

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 350)
    return () => window.clearTimeout(timer)
  }, [query])

  // New playlist or new search: reset and fetch the first page.
  useEffect(() => {
    let cancelled = false
    setVideos([])
    setCursor(null)
    setSelected(new Set())
    setStatus(null)
    setRemoteTitle(null)
    void fetchPage({ id: playlistId, q: debounced || undefined, limit: PAGE_SIZE })
      .unwrap()
      .then((page) => {
        if (cancelled) return
        setVideos(page.videos)
        setCursor(page.nextCursor)
        setRemoteTitle(page.title)
      })
      .catch(() => {
        if (!cancelled) setStatus('That playlist could not be read. Try its videos one by one.')
      })
    return () => {
      cancelled = true
    }
  }, [playlistId, debounced, fetchPage])

  async function loadMore(): Promise<void> {
    if (!cursor) return
    try {
      const page = await fetchPage({ id: playlistId, q: debounced || undefined, limit: PAGE_SIZE, cursor }).unwrap()
      setVideos((prev) => {
        const seen = new Set(prev.map((v) => v.videoId))
        return [...prev, ...page.videos.filter((v) => !seen.has(v.videoId))]
      })
      setCursor(page.nextCursor)
      if (page.title && !remoteTitle) setRemoteTitle(page.title)
    } catch {
      setStatus('More videos could not be loaded. Try again.')
    }
  }

  function toggleSelect(videoId: string): void {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(videoId)) next.delete(videoId)
      else next.add(videoId)
      return next
    })
  }

  const selectedVideos = useMemo(
    () => videos.filter((v) => selected.has(v.videoId)),
    [videos, selected],
  )

  async function handleSave(): Promise<void> {
    setStatus(null)
    try {
      await savePlaylist({
        playlistId,
        title: remoteTitle ?? undefined,
        groupId: targetGroupId || undefined,
        groupName: !targetGroupId && !saved ? (remoteTitle ?? undefined) : undefined,
      }).unwrap()
      setStatus(saved ? 'Playlist updated.' : 'Playlist saved — selected videos can go to its group.')
    } catch {
      setStatus('That playlist could not be saved. Try again.')
    }
  }

  async function handleImport(): Promise<void> {
    const groupId = targetGroupId || saved?.groupId || groups[0]?.id
    if (!groupId) {
      setStatus('Create a video group first, then import into it.')
      return
    }
    if (selectedVideos.length === 0) {
      setStatus('Select at least one video to import.')
      return
    }
    setStatus(null)
    try {
      // Import needs a saved ref: persist first when this playlist is new.
      let savedId = saved?.id ?? null
      let justSaved = false
      if (!savedId) {
        const created = await savePlaylist({
          playlistId,
          title: remoteTitle ?? undefined,
          groupId,
        }).unwrap()
        savedId = created.playlist.id
        justSaved = true
      }
      const result = await importVideos({ id: savedId, groupId, videos: selectedVideos }).unwrap()
      setSelected(new Set())
      const prefix = justSaved ? 'Playlist saved; ' : ''
      setStatus(
        result.added === 0
          ? `${prefix}Those videos are already in that group.`
          : `${prefix}Added ${result.added} video${result.added === 1 ? '' : 's'}${result.skipped > 0 ? ` (${result.skipped} already saved).` : '.'}`,
      )
    } catch {
      setStatus('Those videos could not be imported. Try again.')
    }
  }

  const busy = pageState.isFetching || saveState.isLoading || importState.isLoading
  const effectiveGroupId = targetGroupId || saved?.groupId || ''

  return (
    <section className="card mt-3" aria-label="Playlist">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="min-w-0 flex-1 truncate text-lg font-bold">{remoteTitle ?? 'Playlist'}</h2>
        {saved ? (
          <span className="muted-label">Saved{cursor ? ` · ${videos.length} shown` : ''}</span>
        ) : (
          <button
            type="button"
            className="btn btn-outline min-h-9 gap-1 px-3 text-sm"
            disabled={busy}
            onClick={() => void handleSave()}
          >
            <BookmarkSimple size={16} weight="bold" />
            Save playlist
          </button>
        )}
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <TextField label="Search videos" value={query} placeholder="Filter by title…" onChange={setQuery} />
        <SelectField
          label="Import into group"
          value={effectiveGroupId}
          options={[
            { value: '', label: groups.length > 0 ? 'Pick a group' : 'Create a group first' },
            ...groups.map((group) => ({ value: group.id, label: group.name })),
          ]}
          onChange={setTargetGroupId}
        />
      </div>

      {pageState.isFetching && videos.length === 0 && (
        <div className="flex justify-center py-6">
          <Spinner size={24} />
        </div>
      )}
      {!pageState.isFetching && videos.length === 0 && !status && (
        <p className="mt-2 text-base text-muted">
          {debounced ? 'No videos match that search.' : 'That playlist has no playable videos.'}
        </p>
      )}

      {videos.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {videos.map((video) => {
            const checked = selected.has(video.videoId)
            return (
              <li
                key={video.videoId}
                className={[
                  'flex w-full items-center gap-2 rounded-control border px-3 py-2 text-left text-md',
                  checked ? 'border-accent bg-accent-soft/40' : 'border-border',
                ].join(' ')}
              >
                <input
                  type="checkbox"
                  aria-label={`Select ${video.title}`}
                  checked={checked}
                  onChange={() => toggleSelect(video.videoId)}
                  className="h-5 w-5 shrink-0 accent-[var(--accent)]"
                />
                <button
                  type="button"
                  className="min-w-0 flex-1 truncate text-left hover:underline"
                  onClick={() => onPlay(video.videoId, video.title)}
                  title={video.title}
                >
                  {video.title}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        {cursor && (
          <button
            type="button"
            className="btn btn-outline flex-1"
            disabled={pageState.isFetching}
            onClick={() => void loadMore()}
          >
            {pageState.isFetching ? 'Loading…' : `Load more (${videos.length} shown)`}
          </button>
        )}
        {videos.length > 0 && (
          <button
            type="button"
            className="btn btn-primary flex-1"
            disabled={busy || selected.size === 0}
            onClick={() => void handleImport()}
          >
            <Plus size={18} weight="bold" />
            {importState.isLoading
              ? 'Importing…'
              : selected.size === 0
                ? 'Select videos to import'
                : `Import ${selected.size} selected`}
          </button>
        )}
      </div>

      {videos.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-ghost min-h-9 px-2 text-sm"
            onClick={() => setSelected(new Set(videos.map((v) => v.videoId)))}
          >
            Select all shown
          </button>
          {selected.size > 0 && (
            <button
              type="button"
              className="btn btn-ghost min-h-9 px-2 text-sm"
              onClick={() => setSelected(new Set())}
            >
              Clear selection
            </button>
          )}
          {saved && (
            <span className="ml-auto inline-flex items-center gap-1 text-sm text-muted">
              <Check size={14} weight="bold" />
              Saved
              <button
                type="button"
                className="underline hover:no-underline"
                onClick={() => {
                  setStatus(null)
                  void deletePlaylist(saved.id)
                    .unwrap()
                    .then(() => setStatus('Removed from saved playlists; imported videos stay.'))
                    .catch(() => setStatus('That playlist could not be removed.'))
                }}
              >
                remove
              </button>
            </span>
          )}
        </div>
      )}

      {status && (
        <p role="status" className="mt-2 text-base text-muted">
          {status}
        </p>
      )}
    </section>
  )
}
