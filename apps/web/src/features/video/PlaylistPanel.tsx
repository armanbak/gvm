import { useEffect, useMemo, useState } from 'react'
import { BookmarkSimple, Check, List, Play, Plus } from '@phosphor-icons/react'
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

function thumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
}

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
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null)
  const [channelTitle, setChannelTitle] = useState<string | null>(null)
  const [videoCountText, setVideoCountText] = useState<string | null>(null)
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
    setThumbnailUrl(null)
    setChannelTitle(null)
    setVideoCountText(null)
    void fetchPage({ id: playlistId, q: debounced || undefined, limit: PAGE_SIZE })
      .unwrap()
      .then((page) => {
        if (cancelled) return
        setVideos(page.videos)
        setCursor(page.nextCursor)
        setRemoteTitle(page.title)
        setThumbnailUrl(page.thumbnailUrl ?? page.videos[0]?.thumbnailUrl ?? null)
        setChannelTitle(page.channelTitle ?? page.videos[0]?.channelTitle ?? null)
        setVideoCountText(page.videoCountText ?? null)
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
      const page = await fetchPage({
        id: playlistId,
        q: debounced || undefined,
        limit: PAGE_SIZE,
        cursor,
      }).unwrap()
      setVideos((prev) => {
        const seen = new Set(prev.map((v) => v.videoId))
        return [...prev, ...page.videos.filter((v) => !seen.has(v.videoId))]
      })
      setCursor(page.nextCursor)
      if (page.title && !remoteTitle) setRemoteTitle(page.title)
      if (!thumbnailUrl) setThumbnailUrl(page.thumbnailUrl ?? page.videos[0]?.thumbnailUrl ?? null)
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
        thumbnailUrl: thumbnailUrl ?? undefined,
        channelTitle: channelTitle ?? undefined,
        videoCountText: videoCountText ?? undefined,
      }).unwrap()
      setStatus(
        saved ? 'Playlist updated.' : 'Playlist saved — selected videos can go to its group.',
      )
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
          thumbnailUrl: thumbnailUrl ?? undefined,
          channelTitle: channelTitle ?? undefined,
          videoCountText: videoCountText ?? undefined,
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
    <section
      className="mt-3 overflow-hidden rounded-3xl border border-border bg-surface shadow-sm"
      aria-label="Playlist"
    >
      <div className="relative h-32 bg-gradient-to-br from-accent-soft via-surface-2 to-warning-soft sm:h-44">
        {thumbnailUrl && (
          <img src={thumbnailUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
        )}
        <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 flex items-end gap-3 p-4 text-white sm:p-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
            <List size={22} weight="bold" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-bold sm:text-2xl">{remoteTitle ?? 'Playlist'}</h2>
            <p className="mt-0.5 truncate text-xs font-semibold text-white/80">
              {[channelTitle, videoCountText ?? `${videos.length}${cursor ? '+' : ''} videos`]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          {saved ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold backdrop-blur-sm">
              <Check size={13} weight="bold" />
              Saved
            </span>
          ) : (
            <button
              type="button"
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-3 text-sm font-bold text-black hover:bg-white/90"
              disabled={busy}
              onClick={() => void handleSave()}
            >
              <BookmarkSimple size={15} weight="bold" />
              Save playlist
            </button>
          )}
        </div>
      </div>

      <div className="p-4 sm:p-5">
        {videos.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-border pb-3">
            <button
              type="button"
              className="btn btn-primary min-h-9 px-3 text-sm"
              onClick={() => {
                const first = videos[0]
                if (first) onPlay(first.videoId, first.title)
              }}
            >
              <Play size={16} weight="fill" />
              Play first
            </button>
            <span className="text-xs text-muted">
              {videos.length}
              {cursor ? '+' : ''} videos loaded
            </span>
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <TextField
            label="Search videos"
            value={query}
            placeholder="Filter by title…"
            onChange={setQuery}
          />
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
          <div className="flex justify-center py-8">
            <Spinner size={24} />
          </div>
        )}
        {!pageState.isFetching && videos.length === 0 && !status && (
          <p className="mt-3 text-sm text-muted">
            {debounced ? 'No videos match that search.' : 'That playlist has no playable videos.'}
          </p>
        )}

        {videos.length > 0 && (
          <ul className="mt-3 space-y-1">
            {videos.map((video, index) => {
              const checked = selected.has(video.videoId)
              return (
                <li
                  key={video.videoId}
                  className={[
                    'flex w-full items-center gap-3 rounded-xl border px-2 py-2 text-left transition-colors',
                    checked
                      ? 'border-accent bg-accent-soft/40'
                      : 'border-transparent hover:bg-surface-2',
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
                    className="group relative w-[112px] shrink-0 overflow-hidden rounded-lg bg-surface-2"
                    onClick={() => onPlay(video.videoId, video.title)}
                    aria-label={`Play ${video.title}`}
                    tabIndex={-1}
                  >
                    <img
                      src={video.thumbnailUrl ?? thumbnail(video.videoId)}
                      alt=""
                      loading="lazy"
                      className="aspect-video w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition group-hover:bg-black/30 group-hover:opacity-100">
                      <Play size={18} weight="fill" />
                    </span>
                    {video.durationText && (
                      <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 text-[10px] font-bold text-white">
                        {video.durationText}
                      </span>
                    )}
                    <span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-[10px] font-bold text-white">
                      {index + 1}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => onPlay(video.videoId, video.title)}
                    title={video.title}
                  >
                    <span className="line-clamp-2 text-sm font-semibold leading-snug hover:text-accent-strong">
                      {video.title}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted">
                      {video.channelTitle ?? channelTitle ?? 'YouTube'}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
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
          <p role="status" className="mt-3 text-sm text-muted">
            {status}
          </p>
        )}
      </div>
    </section>
  )
}
