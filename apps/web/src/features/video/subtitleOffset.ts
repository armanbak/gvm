/**
 * Per-video subtitle/audio sync offset, in seconds. Positive shifts the
 * subtitles later (they were appearing before the words were spoken);
 * negative shifts them earlier. One release of a film and its subtitle file
 * rarely line up exactly, so the learner nudges the track until it matches
 * the audio — and the choice is remembered for that video, the same way its
 * subtitle placement is (see `subtitleLayout.ts`).
 */
const STORAGE_PREFIX = 'wortschatz.subtitleOffset.v1:'

export const SUBTITLE_SHIFT_MIN = -120
export const SUBTITLE_SHIFT_MAX = 120

function storageKey(videoKey: string): string {
  return `${STORAGE_PREFIX}${encodeURIComponent(videoKey)}`
}

/** Clamps to the supported range and snaps to a tenth of a second. */
export function clampSubtitleShift(seconds: number): number {
  if (!Number.isFinite(seconds)) return 0
  const snapped = Math.round(seconds * 10) / 10
  const clamped = Math.min(SUBTITLE_SHIFT_MAX, Math.max(SUBTITLE_SHIFT_MIN, snapped))
  return clamped === 0 ? 0 : clamped
}

/** `+1.5s` / `-0.5s` / `0.0s` — the readout shown next to the sync controls. */
export function formatSubtitleShift(seconds: number): string {
  const value = clampSubtitleShift(seconds)
  if (value === 0) return '0.0s'
  return `${value > 0 ? '+' : '-'}${Math.abs(value).toFixed(1)}s`
}

/** The remembered shift for one video, or 0 when it was never adjusted. */
export function readSubtitleOffset(videoKey: string | null | undefined): number {
  if (!videoKey || typeof localStorage === 'undefined') return 0
  try {
    const raw = localStorage.getItem(storageKey(videoKey))
    if (!raw) return 0
    return clampSubtitleShift(Number(raw))
  } catch {
    /* corrupt or unavailable storage: subtitles stay where the file puts them */
    return 0
  }
}

/** Remembers one video's shift; a zero shift forgets the entry again. */
export function writeSubtitleOffset(
  videoKey: string | null | undefined,
  seconds: number,
): void {
  if (!videoKey || typeof localStorage === 'undefined') return
  const value = clampSubtitleShift(seconds)
  try {
    if (value === 0) localStorage.removeItem(storageKey(videoKey))
    else localStorage.setItem(storageKey(videoKey), String(value))
  } catch {
    /* private mode or quota: the shift still applies for this session */
  }
}
