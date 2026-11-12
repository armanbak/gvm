/**
 * Per-video subtitle placement. `x` and `y` are percentages of the player
 * stage, with `x = 50, y = 50` at its centre. Keeping the centre point (rather
 * than pixels) means a dragged subtitle stays put when the player goes
 * fullscreen or the window is resized.
 */
export interface SubtitleLayout {
  x: number
  y: number
  /** Font size in pixels for the overlaid cue. */
  fontSize: number
  /**
   * Width of the subtitle box as a percentage of the stage. Optional so layouts
   * saved before resizing existed keep working; the view falls back to 80%.
   */
  width?: number
}

export const SUBTITLE_FONT_SIZE_MIN = 14
export const SUBTITLE_FONT_SIZE_MAX = 32
export const SUBTITLE_WIDTH_MIN = 20
export const SUBTITLE_WIDTH_MAX = 100
export const DEFAULT_SUBTITLE_WIDTH = 80
export const DEFAULT_SUBTITLE_LAYOUT: SubtitleLayout = {
  x: 50,
  y: 84,
  fontSize: 18,
  width: DEFAULT_SUBTITLE_WIDTH,
}

const STORAGE_PREFIX = 'wortschatz.subtitleLayout.v1:'
/** Previous preset-based storage: migrate top/middle/bottom on first read. */
const LEGACY_PREFIX = 'wortschatz.subtitlePosition.v1:'
const LEGACY_Y: Record<string, number> = { top: 18, middle: 50, bottom: 84 }

function storageKey(videoKey: string): string {
  return `${STORAGE_PREFIX}${encodeURIComponent(videoKey)}`
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function normalizeLayout(raw: unknown): SubtitleLayout | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { x, y, fontSize, width } = raw as Partial<SubtitleLayout>
  if (![x, y, fontSize].every((value) => typeof value === 'number' && Number.isFinite(value))) {
    return null
  }
  return {
    x: clamp(x!, 0, 100),
    y: clamp(y!, 0, 100),
    fontSize: clamp(Math.round(fontSize!), SUBTITLE_FONT_SIZE_MIN, SUBTITLE_FONT_SIZE_MAX),
    width:
      typeof width === 'number' && Number.isFinite(width)
        ? clamp(Math.round(width), SUBTITLE_WIDTH_MIN, SUBTITLE_WIDTH_MAX)
        : DEFAULT_SUBTITLE_WIDTH,
  }
}

/**
 * Subtitle placement and size are remembered per video: one clip may have text
 * burned in at the bottom while another needs the overlay moved out of the way.
 */
export function readSubtitleLayout(
  videoKey: string | null | undefined,
  fallback: SubtitleLayout = DEFAULT_SUBTITLE_LAYOUT,
): SubtitleLayout {
  if (!videoKey || typeof localStorage === 'undefined') return { ...fallback }
  try {
    const raw = localStorage.getItem(storageKey(videoKey))
    if (raw) {
      const parsed = normalizeLayout(JSON.parse(raw))
      if (parsed) return parsed
    }
    const legacy = localStorage.getItem(`${LEGACY_PREFIX}${encodeURIComponent(videoKey)}`)
    if (legacy) {
      // Presets were stored raw; accept a JSON string too for older builds.
      let preset = legacy
      try {
        const parsed: unknown = JSON.parse(legacy)
        if (typeof parsed === 'string') preset = parsed
      } catch {
        /* raw preset string */
      }
      if (preset in LEGACY_Y) {
        return { ...fallback, y: LEGACY_Y[preset]! }
      }
    }
  } catch {
    /* corrupt or unavailable storage: fall back to the default placement */
  }
  return { ...fallback }
}

export function writeSubtitleLayout(
  videoKey: string | null | undefined,
  layout: SubtitleLayout,
): void {
  if (!videoKey || typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(storageKey(videoKey), JSON.stringify(layout))
  } catch {
    /* private mode: the layout still applies for this session */
  }
}

/** Forgets every per-video position so the global layout applies everywhere. */
export function clearSubtitleLayouts(): void {
  if (typeof localStorage === 'undefined') return
  try {
    const keys: string[] = []
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key && (key.startsWith(STORAGE_PREFIX) || key.startsWith(LEGACY_PREFIX))) {
        keys.push(key)
      }
    }
    for (const key of keys) localStorage.removeItem(key)
  } catch {
    /* private mode: nothing to clear */
  }
}
