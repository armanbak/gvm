/**
 * Session-scoped player preferences. Playback speed and quality are things a
 * learner adjusts for the current sitting, not permanent profile settings; they
 * therefore live in `sessionStorage` and reset when the browser session ends.
 * The account settings supply the starting values.
 */
export interface PlayerSession {
  playbackRate?: number
  quality?: string
  /** 0..1, applied to both players for the rest of the browser session. */
  volume?: number
  muted?: boolean
}

const STORAGE_KEY = 'wortschatz.playerSession.v1'

export function readPlayerSession(): PlayerSession {
  if (typeof sessionStorage === 'undefined') return {}
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as PlayerSession
    return {
      playbackRate:
        typeof parsed.playbackRate === 'number' && Number.isFinite(parsed.playbackRate)
          ? parsed.playbackRate
          : undefined,
      quality: typeof parsed.quality === 'string' ? parsed.quality : undefined,
      volume:
        typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
          ? Math.min(1, Math.max(0, parsed.volume))
          : undefined,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : undefined,
    }
  } catch {
    return {}
  }
}

export function writePlayerSession(patch: PlayerSession): void {
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readPlayerSession(), ...patch }))
  } catch {
    /* private mode: the choice still applies for this page */
  }
}
