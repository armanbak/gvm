import { useState } from 'react'
import { Link as LinkIcon, List, Plus } from '@phosphor-icons/react'
import type { SavedPlaylist } from '@wortschatz/shared'
import { parsePlaylistLink, parseVideoLink } from '../../../lib/captions'
import { useDeletePlaylistMutation } from '../../api/apiSlice'
import { AddPlaylistDialog } from './AddPlaylistDialog'
import { PlaylistCard, WatchEmpty } from './cards'

interface WatchPlaylistsViewProps {
  playlists: SavedPlaylist[]
  loading: boolean
  error: boolean
  onOpenPlaylist: (playlistId: string) => void
}

/** Saved playlists plus a paste-a-link entry point. */
export function WatchPlaylistsView({
  playlists,
  loading,
  error,
  onOpenPlaylist,
}: WatchPlaylistsViewProps) {
  const [link, setLink] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [deletePlaylist] = useDeletePlaylistMutation()

  function openLink(): void {
    const playlistId = parsePlaylistLink(link)
    const parsed = parseVideoLink(link)
    setProblem(null)
    if (playlistId) {
      setLink('')
      onOpenPlaylist(playlistId)
    } else if (parsed.kind === 'video') {
      setProblem('That is a single video. Use Search or the Player tab to watch it.')
    } else {
      setProblem('Paste a YouTube playlist URL, for example youtube.com/playlist?list=…')
    }
  }

  return (
    <div className="mt-4 space-y-6">
      <section className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Saved playlists</h2>
            <p className="mt-0.5 text-sm text-muted">
              Open any public playlist, then save it here or import selected videos into a group.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-bold text-accent-strong">
              {playlists.length} saved
            </span>
            <button
              type="button"
              className="btn btn-primary min-h-9 px-3 text-sm"
              onClick={() => setAddOpen(true)}
            >
              <Plus size={16} weight="bold" />
              Add playlist
            </button>
          </div>
        </div>
        <form
          className="mt-4 flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault()
            openLink()
          }}
        >
          <label className="min-w-0 flex-1">
            <span className="muted-label mb-1.5 block">Playlist link</span>
            <input
              className="field"
              value={link}
              placeholder="https://www.youtube.com/playlist?list=…"
              onChange={(event) => setLink(event.target.value)}
              aria-label="Playlist link"
            />
          </label>
          <button type="submit" className="btn btn-primary shrink-0 self-end">
            <LinkIcon size={17} weight="bold" />
            Browse playlist
          </button>
        </form>
        {problem && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {problem}
          </p>
        )}
      </section>

      {error && (
        <div className="rounded-2xl border border-danger/30 bg-danger-soft/50 p-4 text-sm">
          <p className="font-semibold">Saved playlists could not be loaded.</p>
          <p className="mt-0.5 text-muted">Check the connection and try again.</p>
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="animate-pulse">
              <div className="aspect-video rounded-2xl bg-surface-2" />
              <div className="mt-3 h-4 w-4/5 rounded bg-surface-2" />
            </div>
          ))}
        </div>
      )}

      {!loading && !error && playlists.length === 0 && (
        <WatchEmpty icon={<List size={28} weight="duotone" />} title="No saved playlists">
          Add a playlist to fetch its photo and keep it here, or browse one above without saving.
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              className="btn btn-primary min-h-9 px-3 text-sm"
              onClick={() => setAddOpen(true)}
            >
              <Plus size={16} weight="bold" />
              Add playlist
            </button>
          </div>
        </WatchEmpty>
      )}

      {!loading && playlists.length > 0 && (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {playlists.map((playlist) => (
            <PlaylistCard
              key={playlist.id}
              playlist={{
                playlistId: playlist.playlistId,
                title: playlist.title,
                thumbnailUrl: playlist.thumbnailUrl,
                channelTitle: playlist.channelTitle,
                videoCountText: playlist.videoCountText,
              }}
              onOpen={onOpenPlaylist}
              onDelete={() => {
                void deletePlaylist(playlist.id)
              }}
            />
          ))}
        </div>
      )}

      <AddPlaylistDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        savedPlaylistIds={new Set(playlists.map((playlist) => playlist.playlistId))}
        onOpenPlaylist={onOpenPlaylist}
      />
    </div>
  )
}
