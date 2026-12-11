import type { CaptionCue } from '@wortschatz/shared'

/**
 * Videos played from disk, remembered on this device only. Nothing is ever
 * uploaded: the video bytes stay where they are, and this store keeps just
 * enough to find them again — the file's name/size/date (its stable
 * `videoKey`), the parsed subtitle cues, and where playback stopped.
 *
 * Browsers cannot reopen a file from a stored path alone, so replay pairs
 * this record with either a File System Access handle kept in IndexedDB
 * (`localFileAccess.ts`, Chromium) or a one-tap re-pick of the same file,
 * whose name and size are checked against this record.
 */
export interface LocalVideoEntry {
  /** Stable bucket: `local:<name>:<size>:<lastModified>` (see WatchPage). */
  videoKey: string
  name: string
  size: number
  lastModified: number
  /** MIME type as the browser reported it, when known. */
  type: string
  subtitleName: string | null
  cues: CaptionCue[]
  /** Seconds watched so far; replay resumes here. */
  positionSeconds: number
  durationSeconds: number | null
  createdAt: number
  updatedAt: number
}

export interface RememberLocalVideo {
  videoKey: string
  name: string
  size: number
  lastModified: number
  type?: string
  subtitleName?: string | null
  cues: CaptionCue[]
}

const STORAGE_KEY = 'wortschatz.localVideos.v1'
/** Subtitle tracks this large already fill a library shelf; older ones go. */
const MAX_ENTRIES = 25
const MAX_CUES = 10_000

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function sanitizeCues(raw: unknown): CaptionCue[] {
  if (!Array.isArray(raw)) return []
  const cues: CaptionCue[] = []
  for (const row of raw.slice(0, MAX_CUES)) {
    if (typeof row !== 'object' || row === null) continue
    const { start, end, text } = row as Partial<CaptionCue>
    if (!isFiniteNumber(start) || !isFiniteNumber(end) || typeof text !== 'string') continue
    if (start < 0 || end <= start || text.trim().length === 0) continue
    cues.push({ start, end, text })
  }
  return cues.sort((a, b) => a.start - b.start)
}

function sanitizeEntry(raw: unknown): LocalVideoEntry | null {
  if (typeof raw !== 'object' || raw === null) return null
  const row = raw as Partial<LocalVideoEntry>
  if (
    typeof row.videoKey !== 'string' ||
    row.videoKey.length === 0 ||
    typeof row.name !== 'string' ||
    row.name.length === 0 ||
    !isFiniteNumber(row.size) ||
    !isFiniteNumber(row.lastModified)
  ) {
    return null
  }
  const cues = sanitizeCues(row.cues)
  if (cues.length === 0) return null
  return {
    videoKey: row.videoKey,
    name: row.name,
    size: row.size,
    lastModified: row.lastModified,
    type: typeof row.type === 'string' ? row.type : '',
    subtitleName: typeof row.subtitleName === 'string' ? row.subtitleName : null,
    cues,
    positionSeconds: isFiniteNumber(row.positionSeconds)
      ? Math.max(0, row.positionSeconds)
      : 0,
    durationSeconds: isFiniteNumber(row.durationSeconds)
      ? Math.max(0, row.durationSeconds)
      : null,
    createdAt: isFiniteNumber(row.createdAt) ? row.createdAt : 0,
    updatedAt: isFiniteNumber(row.updatedAt) ? row.updatedAt : 0,
  }
}

/** Every remembered file, most recently played first. */
export function listLocalVideos(): LocalVideoEntry[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .map(sanitizeEntry)
      .filter((entry): entry is LocalVideoEntry => entry !== null)
      .sort((a, b) => b.updatedAt - a.updatedAt)
  } catch {
    /* corrupt store: the shelf simply starts empty and heals on next save */
    return []
  }
}

function persist(entries: LocalVideoEntry[]): void {
  if (typeof localStorage === 'undefined') return
  const sorted = [...entries].sort((a, b) => b.updatedAt - a.updatedAt)
  if (sorted.length === 0) {
    try {
      localStorage.setItem(STORAGE_KEY, '[]')
    } catch {
      /* private mode: nothing to persist either way */
    }
    return
  }
  // A full localStorage (many long subtitle tracks) drops the oldest
  // memories first instead of losing the newest one.
  for (let count = Math.min(sorted.length, MAX_ENTRIES); count > 0; count -= 1) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sorted.slice(0, count)))
      return
    } catch {
      /* quota: retry with only the most recent entries */
    }
  }
}

/**
 * Remembers (or refreshes) one played file. Re-remembering the same file —
 * picking it again after a browser change — keeps its resume position.
 */
export function rememberLocalVideo(input: RememberLocalVideo): LocalVideoEntry {
  const now = Date.now()
  const existing = listLocalVideos().find((entry) => entry.videoKey === input.videoKey)
  const entry: LocalVideoEntry = {
    videoKey: input.videoKey,
    name: input.name,
    size: input.size,
    lastModified: input.lastModified,
    type: input.type ?? existing?.type ?? '',
    subtitleName: input.subtitleName ?? existing?.subtitleName ?? null,
    cues: sanitizeCues(input.cues),
    positionSeconds: existing?.positionSeconds ?? 0,
    durationSeconds: existing?.durationSeconds ?? null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  }
  persist([
    entry,
    ...listLocalVideos().filter((item) => item.videoKey !== input.videoKey),
  ].slice(0, MAX_ENTRIES))
  return entry
}

/** One remembered file by its stable key, or null. */
export function getLocalVideo(videoKey: string | null | undefined): LocalVideoEntry | null {
  if (!videoKey) return null
  return listLocalVideos().find((entry) => entry.videoKey === videoKey) ?? null
}

/**
 * Saves where playback stopped. Unknown keys are ignored — only files that
 * were remembered when their subtitles were picked get a resume point.
 */
export function updateLocalVideoPosition(
  videoKey: string | null | undefined,
  positionSeconds: number,
  durationSeconds?: number | null,
): void {
  if (!videoKey || !Number.isFinite(positionSeconds)) return
  const entries = listLocalVideos()
  const entry = entries.find((item) => item.videoKey === videoKey)
  if (!entry) return
  entry.positionSeconds = Math.max(0, Math.floor(positionSeconds))
  if (durationSeconds !== undefined) {
    entry.durationSeconds =
      durationSeconds !== null && Number.isFinite(durationSeconds) && durationSeconds > 0
        ? durationSeconds
        : null
  }
  entry.updatedAt = Date.now()
  persist(entries)
}

/** Forgets one file's memory (its handle is dropped by the caller). */
export function forgetLocalVideo(videoKey: string): void {
  persist(listLocalVideos().filter((entry) => entry.videoKey !== videoKey))
}
