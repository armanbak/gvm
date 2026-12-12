/**
 * User-facing settings. Kept free of Zod so the app shell can import the
 * defaults without pulling the whole validation layer into the initial bundle.
 */
import { CEFR_LEVELS, type CefrLevel } from './constants'
import { DEFAULT_MODEL_ID, isModelId } from './models'

export type ThemeChoice = 'light' | 'dark' | 'system'

/** Neutral palette a theme is built on: warm paper, cool slate, forest, blush or mono. */
export const THEME_PACKS = [
  'warm',
  'cool',
  'forest',
  'blush',
  'mono',
  'sand',
  'slate',
  'ocean',
  'plum',
  'mint',
  'coffee',
  'porcelain',
  'ink',
  'pine',
  'terra',
  'lilac',
] as const
export type ThemePack = (typeof THEME_PACKS)[number]

/** Accent palette the interactive elements use. `custom` reads `customAccent`. */
export const ACCENT_COLORS = [
  'indigo',
  'ocean',
  'teal',
  'emerald',
  'amber',
  'coral',
  'rose',
  'violet',
  'graphite',
  'sky',
  'lime',
  'fuchsia',
  'copper',
  'iris',
  'sage',
  'crimson',
  'custom',
] as const
export type AccentColor = (typeof ACCENT_COLORS)[number]

/** How tightly the interface packs its controls. */
export const UI_DENSITIES = ['compact', 'cozy', 'airy'] as const
export type UiDensity = (typeof UI_DENSITIES)[number]

/** Global corner softness. */
export const CORNER_STYLES = ['sharp', 'soft', 'round'] as const
export type CornerStyle = (typeof CORNER_STYLES)[number]

/** Scale applied to the whole interface, not just text. */
export const FONT_SCALES = ['small', 'default', 'large', 'xlarge'] as const
export type FontScale = (typeof FONT_SCALES)[number]

/** Self-hosted interface typefaces. `system` uses the platform UI font. */
export const UI_FONTS = [
  'inter',
  'manrope',
  'space-grotesk',
  'dm-sans',
  'figtree',
  'outfit',
  'plus-jakarta',
  'nunito',
  'lora',
  'source-serif',
  'system',
] as const
export type UiFont = (typeof UI_FONTS)[number]

/** Text weight choices, mapped to CSS font-weight numbers by the theme. */
export const FONT_WEIGHTS = ['light', 'regular', 'medium', 'semibold', 'bold'] as const
export type FontWeightChoice = (typeof FONT_WEIGHTS)[number]

/** Text size, independent of the layout scale. */
export const TEXT_SIZES = ['small', 'default', 'large', 'xlarge'] as const
export type TextSize = (typeof TEXT_SIZES)[number]

/** What sits behind the content: a flat colour, glow, texture or pattern. */
export const BACKGROUND_STYLES = [
  'plain',
  'aura',
  'mesh',
  'paper',
  'grid',
  'dots',
  'sunset',
  'aurora',
  'lagoon',
  'dawn',
  'dusk',
  'sakura',
  'nebula',
  'forest-mist',
  'linen',
] as const
export type BackgroundStyle = (typeof BACKGROUND_STYLES)[number]

/** Surface treatment for cards: flat, elevated or frosted glass. */
export const CARD_STYLES = ['flat', 'elevated', 'glass'] as const
export type CardStyle = (typeof CARD_STYLES)[number]

/** Whether interface transitions and decoration animations run. */
export const MOTION_CHOICES = ['full', 'reduced'] as const
export type MotionChoice = (typeof MOTION_CHOICES)[number]

/** How the AI should shape the lemmas it returns. */
export type LemmaForm = 'input' | 'infinitive' | 'base'

/** How much the model may think before answering word tasks. */
export type ThinkingLevel = 'low' | 'medium' | 'high'

/** Which word-generation prompt to use: the detailed one or the classic one. */
export type PromptVersion = 'classic' | 'detailed'

/** How long examples should be: short (~8-12 words), medium (~10-20), long (~15-30). */
export type ExampleLength = 'short' | 'medium' | 'long'

/** How video subtitles render: overlaid on the video or as lines below it. */
export type SubtitleMode = 'overlay' | 'lines'

/**
 * What tapping a subtitle word does: instant Persian (+queue), Persian only,
 * or queue only.
 */
export type SubtitleTap = 'persian' | 'persian_only' | 'queue'

/** Playback speeds the global player settings can pick from. */
export const PLAYER_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const
export type PlayerSpeed = (typeof PLAYER_SPEEDS)[number]

/** How far the player's rewind / forward buttons jump, in seconds. */
export const PLAYER_SEEK_OPTIONS = [5, 10, 15, 30] as const
export type PlayerSeekSeconds = (typeof PLAYER_SEEK_OPTIONS)[number]

/**
 * Default subtitle placement, as percentages of the player stage with
 * `x = 50, y = 50` at the centre. Shared so the settings form and the player
 * use the exact same shape and clamp rules.
 */
export interface PlayerSubtitleLayout {
  x: number
  y: number
  fontSize: number
}

export const PLAYER_SUBTITLE_FONT_MIN = 14
export const PLAYER_SUBTITLE_FONT_MAX = 32
export const DEFAULT_PLAYER_SUBTITLE_LAYOUT: PlayerSubtitleLayout = {
  x: 50,
  y: 84,
  fontSize: 18,
}

/** Colour palettes the video player chrome can use independently of the app. */
export const PLAYER_THEMES = [
  'app',
  'midnight',
  'graphite',
  'paper',
  'sand',
  'ocean',
  'plum',
] as const
export type PlayerTheme = (typeof PLAYER_THEMES)[number]

/** How far ahead the background Persian prefetch keeps upcoming words ready. */
export const PREFETCH_LOOKAHEAD_OPTIONS = [1, 2, 5, 10] as const
export type PrefetchLookaheadMinutes = (typeof PREFETCH_LOOKAHEAD_OPTIONS)[number]

/** How many words ahead in a reading text the background prefetch warms. */
export const READING_PREFETCH_AHEAD_OPTIONS = [20, 40, 60, 100] as const
export type ReadingPrefetchAheadWords = (typeof READING_PREFETCH_AHEAD_OPTIONS)[number]

/** Colors a reader highlight can use. Kept as keys so each theme can tune its own shade. */
export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink', 'purple', 'teal'] as const
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number]

/** Words the library loads per page. `-1` loads everything at once. */
export const WORDS_PER_PAGE_OPTIONS = [10, 25, 50, 100, -1] as const
export type WordsPerPage = (typeof WORDS_PER_PAGE_OPTIONS)[number]

/** Words the video lookup queue holds. Enforced at queue time, not by deletion. */
export const QUEUE_LIMIT_OPTIONS = [20, 50, 100, 200] as const
export type QueueLimit = (typeof QUEUE_LIMIT_OPTIONS)[number]

/**
 * Primary navigation destinations, in the default order. Stable ids let a
 * saved order survive label, route and icon changes.
 */
export const NAV_ITEM_IDS = [
  'library',
  'read',
  'learn',
  'focus',
  'watch',
  'local',
  'lab',
  'review',
  'categories',
  'import',
] as const
export type NavItemId = (typeof NAV_ITEM_IDS)[number]

export interface Settings {
  theme: ThemeChoice
  /**
   * Turn the theme studio off and render the original, pre-theme design.
   * Only `theme` and `highlightColor` keep working in this mode.
   */
  classicDesign: boolean
  /** Neutral palette behind the whole app. */
  themePack: ThemePack
  /** Accent palette used by buttons, links and active navigation. */
  accent: AccentColor
  /** Hex colour used when `accent` is `custom` (lower-case #rrggbb). */
  customAccent: string
  /** How tightly cards, controls and navigation pack together. */
  density: UiDensity
  /** Corner radius language. */
  corners: CornerStyle
  /** Interface scale. */
  fontScale: FontScale
  /** Interface typeface. */
  fontFamily: UiFont
  /** Typeface used by learning cards and other content surfaces. */
  contentFontFamily: UiFont
  /** Base weight of interface text. */
  fontWeight: FontWeightChoice
  /** Base weight of learning content. */
  contentFontWeight: FontWeightChoice
  /** Text size, independent of the layout scale. */
  textSize: TextSize
  /** Background treatment behind the content. */
  background: BackgroundStyle
  /** How strongly the background treatment shows through (0.2-1.5). */
  backgroundIntensity: number
  /** Let the background treatment drift slowly. */
  backgroundAnimated: boolean
  /** Optional flat colour behind everything ('' keeps the theme pack value). */
  customBackground: string
  /** Optional card surface colour ('' keeps the theme pack value). */
  customSurface: string
  /** Optional body text colour ('' keeps the theme pack value). */
  customText: string
  /** Optional border colour ('' keeps the theme pack value). */
  customBorder: string
  /** Card surface treatment. */
  cardStyle: CardStyle
  /**
   * Translucent surfaces for cards and chrome (tab bar, menus, sheets,
   * dialogs), independent of the actual backdrop blur below.
   */
  surfaceTransparency: boolean
  /**
   * Actual frosted-glass backdrop blur behind chrome surfaces (tab bar,
   * menus, sheets, dialogs). Independent of `surfaceTransparency`.
   */
  backdropBlur: boolean
  /** Whether interface motion plays. */
  motion: MotionChoice
  showPersian: boolean
  /** Color used for saved reader highlights. */
  highlightColor: HighlightColor
  defaultModel: string
  /** Model the instant Persian bubble and its background prefetch use. */
  bubbleModel: string
  askForProofread: boolean
  /** How the AI should shape the lemmas it returns: as typed, verbs as infinitive, or everything as base form. */
  lemmaForm: LemmaForm
  /** Accept entries with empty optional fields (e.g. adjectives without a superlative) instead of rejecting them. */
  flexibleFields: boolean
  /**
   * Legacy predecessor of `lemmaForm`. Accepted for old stored settings and
   * migrated by `normalizeSettings`; new code should read `lemmaForm`.
   */
  verbsToInfinitive?: boolean
  /** Keep the library action button pinned to the bottom-right corner. */
  fabLocked: boolean
  /** Show the duplicate finder action in the Library header. */
  showDuplicates: boolean
  /** Show the theme switch inside the header quick-access menu. */
  showQuickTheme: boolean
  /** Show the Persian-text toggle inside the header quick-access menu. */
  showQuickPersian: boolean
  /** Show sign out inside the header quick-access menu. */
  showQuickSignOut: boolean
  /** Show profile switching inside the header quick-access menu. */
  showQuickAccounts: boolean
  /**
   * Order of the primary navigation destinations, including hidden ones.
   * Normalization keeps every known id exactly once, so a new destination
   * appends to an old saved order instead of disappearing.
   */
  navOrder: NavItemId[]
  /** Primary navigation destinations hidden from the sidebar and bottom bar. */
  hiddenNavItems: NavItemId[]
  /** Words per AI request (1-5). Fewer words per request means fewer cut-off answers. */
  aiBatchSize: number
  /** Sampling temperature for word generation (0-1). Lower is more exact. */
  temperature: number
  /** How much the model thinks before answering word tasks. */
  thinkingLevel: ThinkingLevel
  /** Which word-generation prompt to use: the detailed one or the classic one. */
  promptVersion: PromptVersion
  /** Examples written per meaning (2-4). */
  examplesPerMeaning: 2 | 3 | 4
  /** How long each example should be. */
  exampleLength: ExampleLength
  /** Sentences written per German explanation (1-3). */
  explanationSentences: 1 | 2 | 3
  /** How video subtitles render: overlaid on the video or as lines below it. */
  subtitleMode: SubtitleMode
  /** Subtitle lines shown below the video in lines mode (1-5). */
  subtitleLines: 1 | 2 | 3 | 4 | 5
  /**
   * Subtitle lines kept visible on the video overlay (1-5), including the
   * active cue. Earlier lines stay tappable after they were spoken.
   */
  subtitleOverlayLines: 1 | 2 | 3 | 4 | 5
  /** Keep the subtitle list pinned to the line being spoken. */
  subtitleFollow: boolean
  /** Blur the video behind the overlaid caption box. */
  subtitleBlur: boolean
  /** What tapping a subtitle word does. */
  subtitleTap: SubtitleTap
  /** Default playback speed for every video. */
  playerSpeed: PlayerSpeed
  /** Seconds skipped by the player's rewind / forward buttons. */
  playerSeekSeconds: PlayerSeekSeconds
  /** Preferred quality; `auto` lets the embed pick. */
  playerQuality: string
  /** Colour palette for the player chrome, independent of the app theme. */
  playerTheme: PlayerTheme
  /** Use one subtitle position everywhere instead of per-video overrides. */
  playerUseGlobalLayout: boolean
  /** Default subtitle placement when no per-video layout exists. */
  playerSubtitleLayout: PlayerSubtitleLayout
  /** Start the next queued video automatically. */
  playerAutoplayNext: boolean
  /** Show the related-videos sidebar beside the player. */
  showRelatedVideos: boolean
  /** Show the curated starter-channel suggestions in Channels. */
  showStarterSuggestions: boolean
  /** Channels included in Watch home's latest feed; empty means every followed channel. */
  watchFeedChannelIds: string[]
  /** Channels hidden from Discover, recommendations and related shelves. */
  ignoredChannelIds: string[]
  /**
   * Warm upcoming subtitle words in the background so an instant Persian tap
   * opens from cache. Only runs for the instant Persian tap modes.
   */
  prefetchPersian: boolean
  /** Only prefetch words AI-rated at this CEFR level or higher. */
  prefetchMinLevel: CefrLevel
  /** How many minutes of upcoming video to keep prefetched. */
  prefetchLookaheadMinutes: PrefetchLookaheadMinutes
  /**
   * Warm words in a generated reading text in the background so a tap opens
   * from cache instead of waiting for Gemini.
   */
  readingPrefetch: boolean
  /** Only prefetch reading words AI-rated at this CEFR level or higher. */
  readingPrefetchMinLevel: CefrLevel
  /** How many words ahead of the reading position to keep ready. */
  readingPrefetchAheadWords: ReadingPrefetchAheadWords
  /** Words the library loads per page; -1 loads everything at once. */
  wordsPerPage: WordsPerPage
  /** Words the video lookup queue holds before new taps are ignored. */
  queueLimit: QueueLimit
  /** Fetch complete entries for queued words without waiting for a tap. */
  autoFetchMeanings: boolean
  /** Queued words per automatic full-entry fetch in Watch. */
  autoFetchBatchSize: 3 | 5 | 10
}

export const DEFAULT_SETTINGS: Settings = {
  // Flagship built-in theme ("Porcelain Ink"): a minimal dark porcelain
  // ground with a soft iris accent and a plain, fast background.
  theme: 'dark',
  classicDesign: false,
  themePack: 'porcelain',
  accent: 'iris',
  customAccent: '#5f66c8',
  density: 'cozy',
  corners: 'soft',
  fontScale: 'default',
  fontFamily: 'inter',
  contentFontFamily: 'manrope',
  fontWeight: 'regular',
  contentFontWeight: 'medium',
  textSize: 'default',
  background: 'plain',
  backgroundIntensity: 1,
  backgroundAnimated: false,
  customBackground: '',
  customSurface: '',
  customText: '',
  customBorder: '',
  cardStyle: 'elevated',
  surfaceTransparency: false,
  backdropBlur: false,
  motion: 'full',
  showPersian: true,
  highlightColor: 'yellow',
  defaultModel: DEFAULT_MODEL_ID,
  bubbleModel: DEFAULT_MODEL_ID,
  askForProofread: false,
  lemmaForm: 'input',
  flexibleFields: true,
  fabLocked: true,
  showDuplicates: true,
  showQuickTheme: true,
  showQuickPersian: true,
  showQuickSignOut: true,
  showQuickAccounts: true,
  navOrder: [...NAV_ITEM_IDS],
  hiddenNavItems: [],
  aiBatchSize: 5,
  temperature: 0.2,
  thinkingLevel: 'medium',
  promptVersion: 'detailed',
  examplesPerMeaning: 3,
  exampleLength: 'medium',
  explanationSentences: 2,
  subtitleMode: 'overlay',
  subtitleLines: 3,
  subtitleOverlayLines: 1,
  subtitleFollow: true,
  subtitleBlur: true,
  subtitleTap: 'queue',
  playerSpeed: 1,
  playerSeekSeconds: 10,
  playerQuality: 'auto',
  playerTheme: 'app',
  playerUseGlobalLayout: true,
  playerSubtitleLayout: DEFAULT_PLAYER_SUBTITLE_LAYOUT,
  playerAutoplayNext: false,
  showRelatedVideos: true,
  showStarterSuggestions: true,
  watchFeedChannelIds: [],
  ignoredChannelIds: [],
  prefetchPersian: true,
  prefetchMinLevel: 'B1',
  prefetchLookaheadMinutes: 2,
  readingPrefetch: true,
  readingPrefetchMinLevel: 'B1',
  readingPrefetchAheadWords: 40,
  wordsPerPage: 10,
  queueLimit: 20,
  autoFetchMeanings: true,
  autoFetchBatchSize: 5,
}

/** Picks a valid member of a fixed set, falling back to the default. */
function pick<T extends string>(choices: readonly T[], value: unknown, fallback: T): T {
  return choices.includes(value as T) ? (value as T) : fallback
}

/** Keeps a custom colour only when it is a plain #rrggbb value. */
function hexOrEmpty(value: unknown): string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim())
    ? value.trim().toLowerCase()
    : ''
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value * 100) / 100))
}

/** Merges stored settings over the defaults and migrates the legacy
 * `verbsToInfinitive` toggle into the `lemmaForm` choice. Old browsers and
 * DB rows that never heard of the new keys keep working.
 */
export function normalizeSettings(raw: Partial<Settings>): Settings {
  const merged = { ...DEFAULT_SETTINGS, ...raw }
  // Drop short-lived flags from old browsers/DB rows: audio-only playback, and
  // the old form-hints toggle (instant lookups now always recognise forms).
  delete (merged as unknown as Record<string, unknown>)['playbackMode']
  delete (merged as unknown as Record<string, unknown>)['formHints']
  merged.theme = pick(['light', 'dark', 'system'] as const, raw.theme, DEFAULT_SETTINGS.theme)
  if (typeof raw.classicDesign !== 'boolean') {
    merged.classicDesign = DEFAULT_SETTINGS.classicDesign
  }
  merged.themePack = pick(THEME_PACKS, raw.themePack, DEFAULT_SETTINGS.themePack)
  merged.accent = pick(ACCENT_COLORS, raw.accent, DEFAULT_SETTINGS.accent)
  const customAccent = typeof raw.customAccent === 'string' ? raw.customAccent.trim() : ''
  merged.customAccent = /^#[0-9a-f]{6}$/i.test(customAccent)
    ? customAccent.toLowerCase()
    : DEFAULT_SETTINGS.customAccent
  merged.density = pick(UI_DENSITIES, raw.density, DEFAULT_SETTINGS.density)
  merged.corners = pick(CORNER_STYLES, raw.corners, DEFAULT_SETTINGS.corners)
  merged.fontScale = pick(FONT_SCALES, raw.fontScale, DEFAULT_SETTINGS.fontScale)
  merged.fontFamily = pick(UI_FONTS, raw.fontFamily, DEFAULT_SETTINGS.fontFamily)
  merged.contentFontFamily = pick(
    UI_FONTS,
    raw.contentFontFamily,
    DEFAULT_SETTINGS.contentFontFamily,
  )
  merged.fontWeight = pick(FONT_WEIGHTS, raw.fontWeight, DEFAULT_SETTINGS.fontWeight)
  merged.contentFontWeight = pick(
    FONT_WEIGHTS,
    raw.contentFontWeight,
    DEFAULT_SETTINGS.contentFontWeight,
  )
  merged.textSize = pick(TEXT_SIZES, raw.textSize, DEFAULT_SETTINGS.textSize)
  merged.background = pick(BACKGROUND_STYLES, raw.background, DEFAULT_SETTINGS.background)
  merged.backgroundIntensity = clamp(
    raw.backgroundIntensity,
    0.2,
    1.5,
    DEFAULT_SETTINGS.backgroundIntensity,
  )
  if (typeof raw.backgroundAnimated !== 'boolean') {
    merged.backgroundAnimated = DEFAULT_SETTINGS.backgroundAnimated
  }
  if (typeof raw.showDuplicates !== 'boolean') {
    merged.showDuplicates = DEFAULT_SETTINGS.showDuplicates
  }
  if (typeof raw.showQuickAccounts !== 'boolean') {
    merged.showQuickAccounts = DEFAULT_SETTINGS.showQuickAccounts
  }
  // Keep every known destination once, append destinations missing from an
  // old saved order, and drop ids this build no longer knows. Hidden items stay
  // in the order so showing one again returns it to its old position.
  const savedOrder = Array.isArray(raw.navOrder) ? raw.navOrder : []
  const order: NavItemId[] = []
  for (const id of savedOrder) {
    if ((NAV_ITEM_IDS as readonly unknown[]).includes(id) && !order.includes(id)) {
      order.push(id)
    }
  }
  for (const id of NAV_ITEM_IDS) {
    if (!order.includes(id)) order.push(id)
  }
  merged.navOrder = order
  const savedHidden = Array.isArray(raw.hiddenNavItems) ? raw.hiddenNavItems : []
  merged.hiddenNavItems = NAV_ITEM_IDS.filter((id) => savedHidden.includes(id))
  merged.customBackground = hexOrEmpty(raw.customBackground)
  merged.customSurface = hexOrEmpty(raw.customSurface)
  merged.customText = hexOrEmpty(raw.customText)
  merged.customBorder = hexOrEmpty(raw.customBorder)
  merged.cardStyle = pick(CARD_STYLES, raw.cardStyle, DEFAULT_SETTINGS.cardStyle)
  if (typeof raw.surfaceTransparency !== 'boolean') {
    merged.surfaceTransparency = DEFAULT_SETTINGS.surfaceTransparency
  }
  if (typeof raw.backdropBlur !== 'boolean') {
    merged.backdropBlur = DEFAULT_SETTINGS.backdropBlur
  }
  merged.motion = pick(MOTION_CHOICES, raw.motion, DEFAULT_SETTINGS.motion)
  if (
    raw.lemmaForm !== 'input' &&
    raw.lemmaForm !== 'infinitive' &&
    raw.lemmaForm !== 'base' &&
    raw.verbsToInfinitive === true
  ) {
    merged.lemmaForm = 'infinitive'
  }
  if (!HIGHLIGHT_COLORS.includes(raw.highlightColor as HighlightColor)) {
    merged.highlightColor = DEFAULT_SETTINGS.highlightColor
  }
  // A saved model that no longer exists falls back to the fast lite default.
  const bubbleModel = typeof raw.bubbleModel === 'string' ? raw.bubbleModel.trim() : ''
  merged.bubbleModel = isModelId(bubbleModel) ? bubbleModel : DEFAULT_SETTINGS.bubbleModel
  // Old browsers and DB rows that never heard of the page size keep working.
  const perPage = raw.wordsPerPage
  if (perPage !== 10 && perPage !== 25 && perPage !== 50 && perPage !== 100 && perPage !== -1) {
    merged.wordsPerPage = DEFAULT_SETTINGS.wordsPerPage
  }
  // Batches larger than 5 no longer exist: long entries need small batches.
  // Zero, negatives and fractions break the worker's slicing, so clamp them
  // exactly like the settings slice does.
  const batchSize = raw.aiBatchSize
  merged.aiBatchSize =
    typeof batchSize === 'number' && Number.isFinite(batchSize)
      ? Math.min(5, Math.max(1, Math.round(batchSize)))
      : DEFAULT_SETTINGS.aiBatchSize
  const temperature = raw.temperature
  merged.temperature =
    typeof temperature === 'number' && Number.isFinite(temperature)
      ? Math.min(1, Math.max(0, Math.round(temperature * 100) / 100))
      : DEFAULT_SETTINGS.temperature
  if (
    raw.thinkingLevel !== 'low' &&
    raw.thinkingLevel !== 'medium' &&
    raw.thinkingLevel !== 'high'
  ) {
    merged.thinkingLevel = DEFAULT_SETTINGS.thinkingLevel
  }
  if (raw.promptVersion !== 'classic' && raw.promptVersion !== 'detailed') {
    merged.promptVersion = DEFAULT_SETTINGS.promptVersion
  }
  if (
    raw.examplesPerMeaning !== 2 &&
    raw.examplesPerMeaning !== 3 &&
    raw.examplesPerMeaning !== 4
  ) {
    merged.examplesPerMeaning = DEFAULT_SETTINGS.examplesPerMeaning
  }
  if (
    raw.exampleLength !== 'short' &&
    raw.exampleLength !== 'medium' &&
    raw.exampleLength !== 'long'
  ) {
    merged.exampleLength = DEFAULT_SETTINGS.exampleLength
  }
  if (
    raw.explanationSentences !== 1 &&
    raw.explanationSentences !== 2 &&
    raw.explanationSentences !== 3
  ) {
    merged.explanationSentences = DEFAULT_SETTINGS.explanationSentences
  }
  if (raw.subtitleMode !== 'overlay' && raw.subtitleMode !== 'lines') {
    merged.subtitleMode = DEFAULT_SETTINGS.subtitleMode
  }
  // Removed choices ('ask' and 'library_first') migrate to 'queue'; anything
  // else unknown falls back to the default.
  const tap = (raw as { subtitleTap?: unknown }).subtitleTap
  if (tap === 'ask' || tap === 'library_first') {
    merged.subtitleTap = 'queue'
  } else if (tap !== 'persian' && tap !== 'persian_only' && tap !== 'queue') {
    merged.subtitleTap = DEFAULT_SETTINGS.subtitleTap
  }
  if (typeof raw.subtitleFollow !== 'boolean') {
    merged.subtitleFollow = DEFAULT_SETTINGS.subtitleFollow
  }
  if (typeof raw.subtitleBlur !== 'boolean') {
    merged.subtitleBlur = DEFAULT_SETTINGS.subtitleBlur
  }
  if (!(PLAYER_SPEEDS as readonly unknown[]).includes(raw.playerSpeed)) {
    merged.playerSpeed = DEFAULT_SETTINGS.playerSpeed
  }
  if (!(PLAYER_SEEK_OPTIONS as readonly unknown[]).includes(raw.playerSeekSeconds)) {
    merged.playerSeekSeconds = DEFAULT_SETTINGS.playerSeekSeconds
  }
  merged.playerQuality =
    typeof raw.playerQuality === 'string' && raw.playerQuality.trim()
      ? raw.playerQuality.trim().slice(0, 24)
      : DEFAULT_SETTINGS.playerQuality
  merged.playerTheme = pick(PLAYER_THEMES, raw.playerTheme, DEFAULT_SETTINGS.playerTheme)
  if (typeof raw.playerUseGlobalLayout !== 'boolean') {
    merged.playerUseGlobalLayout = DEFAULT_SETTINGS.playerUseGlobalLayout
  }
  const layout = raw.playerSubtitleLayout
  const fallbackLayout = DEFAULT_SETTINGS.playerSubtitleLayout
  merged.playerSubtitleLayout = {
    x: clamp(layout?.x, 4, 96, fallbackLayout.x),
    y: clamp(layout?.y, 4, 96, fallbackLayout.y),
    fontSize: clamp(
      layout?.fontSize,
      PLAYER_SUBTITLE_FONT_MIN,
      PLAYER_SUBTITLE_FONT_MAX,
      fallbackLayout.fontSize,
    ),
  }
  if (typeof raw.playerAutoplayNext !== 'boolean') {
    merged.playerAutoplayNext = DEFAULT_SETTINGS.playerAutoplayNext
  }
  if (typeof raw.showRelatedVideos !== 'boolean') {
    merged.showRelatedVideos = DEFAULT_SETTINGS.showRelatedVideos
  }
  if (typeof raw.showStarterSuggestions !== 'boolean') {
    merged.showStarterSuggestions = DEFAULT_SETTINGS.showStarterSuggestions
  }
  merged.watchFeedChannelIds = Array.isArray(raw.watchFeedChannelIds)
    ? [
        ...new Set(
          raw.watchFeedChannelIds
            .filter((id): id is string => typeof id === 'string')
            .map((id) => id.trim())
            .filter(Boolean),
        ),
      ].slice(0, 200)
    : DEFAULT_SETTINGS.watchFeedChannelIds
  merged.ignoredChannelIds = Array.isArray(raw.ignoredChannelIds)
    ? [
        ...new Set(
          raw.ignoredChannelIds
            .filter((id): id is string => typeof id === 'string')
            .map((id) => id.trim())
            .filter(Boolean),
        ),
      ].slice(0, 500)
    : DEFAULT_SETTINGS.ignoredChannelIds
  if (typeof raw.prefetchPersian !== 'boolean') {
    merged.prefetchPersian = DEFAULT_SETTINGS.prefetchPersian
  }
  if (!(CEFR_LEVELS as readonly unknown[]).includes(raw.prefetchMinLevel)) {
    merged.prefetchMinLevel = DEFAULT_SETTINGS.prefetchMinLevel
  }
  if (!(PREFETCH_LOOKAHEAD_OPTIONS as readonly unknown[]).includes(raw.prefetchLookaheadMinutes)) {
    merged.prefetchLookaheadMinutes = DEFAULT_SETTINGS.prefetchLookaheadMinutes
  }
  if (typeof raw.readingPrefetch !== 'boolean') {
    merged.readingPrefetch = DEFAULT_SETTINGS.readingPrefetch
  }
  if (!(CEFR_LEVELS as readonly unknown[]).includes(raw.readingPrefetchMinLevel)) {
    merged.readingPrefetchMinLevel = DEFAULT_SETTINGS.readingPrefetchMinLevel
  }
  if (
    !(READING_PREFETCH_AHEAD_OPTIONS as readonly unknown[]).includes(raw.readingPrefetchAheadWords)
  ) {
    merged.readingPrefetchAheadWords = DEFAULT_SETTINGS.readingPrefetchAheadWords
  }
  if (
    raw.subtitleLines !== 1 &&
    raw.subtitleLines !== 2 &&
    raw.subtitleLines !== 3 &&
    raw.subtitleLines !== 4 &&
    raw.subtitleLines !== 5
  ) {
    merged.subtitleLines = DEFAULT_SETTINGS.subtitleLines
  }
  if (
    raw.subtitleOverlayLines !== 1 &&
    raw.subtitleOverlayLines !== 2 &&
    raw.subtitleOverlayLines !== 3 &&
    raw.subtitleOverlayLines !== 4 &&
    raw.subtitleOverlayLines !== 5
  ) {
    merged.subtitleOverlayLines = DEFAULT_SETTINGS.subtitleOverlayLines
  }
  if (
    raw.queueLimit !== 20 &&
    raw.queueLimit !== 50 &&
    raw.queueLimit !== 100 &&
    raw.queueLimit !== 200
  ) {
    merged.queueLimit = DEFAULT_SETTINGS.queueLimit
  }
  if (typeof raw.autoFetchMeanings !== 'boolean') {
    merged.autoFetchMeanings = DEFAULT_SETTINGS.autoFetchMeanings
  }
  if (
    raw.autoFetchBatchSize !== 3 &&
    raw.autoFetchBatchSize !== 5 &&
    raw.autoFetchBatchSize !== 10
  ) {
    merged.autoFetchBatchSize = DEFAULT_SETTINGS.autoFetchBatchSize
  }
  return merged
}
