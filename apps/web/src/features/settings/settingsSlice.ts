import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { CefrLevel } from '@wortschatz/shared/constants'
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  type AccentColor,
  type BackgroundStyle,
  type CardStyle,
  type CornerStyle,
  type ExampleLength,
  type FontScale,
  type FontWeightChoice,
  type HighlightColor,
  type LemmaForm,
  type MotionChoice,
  NAV_ITEM_IDS,
  type NavItemId,
  type PlayerSpeed,
  type PlayerSeekSeconds,
  type PlayerSubtitleLayout,
  type PlayerTheme,
  type PrefetchLookaheadMinutes,
  type PromptVersion,
  type QueueLimit,
  type ReadingPrefetchAheadWords,
  type Settings,
  type SubtitleMode,
  type SubtitleTap,
  type TextSize,
  type ThemeChoice,
  type ThemePack,
  type ThinkingLevel,
  type UiDensity,
  type UiFont,
  type WordsPerPage,
} from '@wortschatz/shared/settings'
import { NAV_ITEM_ID_SET } from '../../components/layout/navItems'

const STORAGE_KEY = 'wortschatz.settings.v1'

/** The four custom colour overrides the appearance studio can write. */
export type CustomColorKey = 'customBackground' | 'customSurface' | 'customText' | 'customBorder'

const HEX = /^#[0-9a-f]{6}$/i

/** UI preferences. Persisted locally now, synced with the signed-in user later. */
type SettingsState = Settings

function load(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    return normalizeSettings(JSON.parse(raw) as Partial<Settings>)
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

const initialState: SettingsState = load()

const settingsSlice = createSlice({
  name: 'settings',
  initialState,
  reducers: {
    setTheme(state, action: PayloadAction<ThemeChoice>) {
      state.theme = action.payload
    },
    setClassicDesign(state, action: PayloadAction<boolean>) {
      state.classicDesign = action.payload
    },
    setThemePack(state, action: PayloadAction<ThemePack>) {
      state.themePack = action.payload
    },
    setAccent(state, action: PayloadAction<AccentColor>) {
      state.accent = action.payload
    },
    setCustomAccent(state, action: PayloadAction<string>) {
      state.customAccent = /^#[0-9a-f]{6}$/i.test(action.payload)
        ? action.payload.toLowerCase()
        : state.customAccent
    },
    setDensity(state, action: PayloadAction<UiDensity>) {
      state.density = action.payload
    },
    setCorners(state, action: PayloadAction<CornerStyle>) {
      state.corners = action.payload
    },
    setFontScale(state, action: PayloadAction<FontScale>) {
      state.fontScale = action.payload
    },
    setFontFamily(state, action: PayloadAction<UiFont>) {
      state.fontFamily = action.payload
    },
    setContentFontFamily(state, action: PayloadAction<UiFont>) {
      state.contentFontFamily = action.payload
    },
    setFontWeight(state, action: PayloadAction<FontWeightChoice>) {
      state.fontWeight = action.payload
    },
    setContentFontWeight(state, action: PayloadAction<FontWeightChoice>) {
      state.contentFontWeight = action.payload
    },
    setTextSize(state, action: PayloadAction<TextSize>) {
      state.textSize = action.payload
    },
    setBackground(state, action: PayloadAction<BackgroundStyle>) {
      state.background = action.payload
    },
    setBackgroundIntensity(state, action: PayloadAction<number>) {
      if (!Number.isFinite(action.payload)) return
      state.backgroundIntensity = Math.min(1.5, Math.max(0.2, action.payload))
    },
    setBackgroundAnimated(state, action: PayloadAction<boolean>) {
      state.backgroundAnimated = action.payload
    },
    setCustomColor(state, action: PayloadAction<{ key: CustomColorKey; value: string }>) {
      const { key, value } = action.payload
      if (value === '' || HEX.test(value)) state[key] = value.toLowerCase()
    },
    resetCustomColors(state) {
      state.customBackground = ''
      state.customSurface = ''
      state.customText = ''
      state.customBorder = ''
    },
    setCardStyle(state, action: PayloadAction<CardStyle>) {
      state.cardStyle = action.payload
    },
    setMotion(state, action: PayloadAction<MotionChoice>) {
      state.motion = action.payload
    },
    /** Applies a whole appearance preset in one dispatch. */
    applyAppearance(
      state,
      action: PayloadAction<
        Pick<
          Settings,
          'themePack' | 'accent' | 'customAccent' | 'background' | 'cardStyle' | 'corners'
        >
      >,
    ) {
      Object.assign(state, action.payload)
    },
    setShowPersian(state, action: PayloadAction<boolean>) {
      state.showPersian = action.payload
    },
    setHighlightColor(state, action: PayloadAction<HighlightColor>) {
      state.highlightColor = action.payload
    },
    setDefaultModel(state, action: PayloadAction<string>) {
      state.defaultModel = action.payload
    },
    setBubbleModel(state, action: PayloadAction<Settings['bubbleModel']>) {
      state.bubbleModel = action.payload
    },
    setAskForProofread(state, action: PayloadAction<boolean>) {
      state.askForProofread = action.payload
    },
    setLemmaForm(state, action: PayloadAction<LemmaForm>) {
      state.lemmaForm = action.payload
    },
    setFlexibleFields(state, action: PayloadAction<boolean>) {
      state.flexibleFields = action.payload
    },
    setFabLocked(state, action: PayloadAction<boolean>) {
      state.fabLocked = action.payload
    },
    setShowDuplicates(state, action: PayloadAction<boolean>) {
      state.showDuplicates = action.payload
    },
    setShowQuickTheme(state, action: PayloadAction<boolean>) {
      state.showQuickTheme = action.payload
    },
    setShowQuickPersian(state, action: PayloadAction<boolean>) {
      state.showQuickPersian = action.payload
    },
    setShowQuickSignOut(state, action: PayloadAction<boolean>) {
      state.showQuickSignOut = action.payload
    },
    setShowQuickAccounts(state, action: PayloadAction<boolean>) {
      state.showQuickAccounts = action.payload
    },
    /**
     * Swap one destination with its nearest rendered neighbour. Shared settings
     * may contain ids for other clients (for example the Android-only Focus
     * tab); those keep their slot and are skipped here.
     */
    moveNavItem(state, action: PayloadAction<{ id: NavItemId; direction: 'up' | 'down' }>) {
      const index = state.navOrder.indexOf(action.payload.id)
      if (index < 0) return
      const step = action.payload.direction === 'up' ? -1 : 1
      let next = index + step
      while (
        next >= 0 &&
        next < state.navOrder.length &&
        !NAV_ITEM_ID_SET.has(state.navOrder[next]!)
      ) {
        next += step
      }
      if (next < 0 || next >= state.navOrder.length) return
      const [item] = state.navOrder.splice(index, 1)
      if (item) state.navOrder.splice(next, 0, item)
    },
    setNavItemHidden(state, action: PayloadAction<{ id: NavItemId; hidden: boolean }>) {
      const hidden = new Set(state.hiddenNavItems)
      if (action.payload.hidden) hidden.add(action.payload.id)
      else hidden.delete(action.payload.id)
      // Store in default order so the saved list stays stable regardless of
      // the sequence the reader toggled the switches.
      state.hiddenNavItems = NAV_ITEM_IDS.filter((id) => hidden.has(id))
    },
    resetNavItems(state) {
      state.navOrder = [...NAV_ITEM_IDS]
      state.hiddenNavItems = []
    },
    setAiBatchSize(state, action: PayloadAction<number>) {
      const size = Math.round(action.payload)
      if (Number.isFinite(size)) state.aiBatchSize = Math.min(5, Math.max(1, size))
    },
    setTemperature(state, action: PayloadAction<number>) {
      const value = action.payload
      if (typeof value === 'number' && Number.isFinite(value)) {
        state.temperature = Math.min(1, Math.max(0, Math.round(value * 100) / 100))
      }
    },
    setThinkingLevel(state, action: PayloadAction<ThinkingLevel>) {
      state.thinkingLevel = action.payload
    },
    setPromptVersion(state, action: PayloadAction<PromptVersion>) {
      state.promptVersion = action.payload
    },
    setExamplesPerMeaning(state, action: PayloadAction<2 | 3 | 4>) {
      state.examplesPerMeaning = action.payload
    },
    setExampleLength(state, action: PayloadAction<ExampleLength>) {
      state.exampleLength = action.payload
    },
    setExplanationSentences(state, action: PayloadAction<1 | 2 | 3>) {
      state.explanationSentences = action.payload
    },
    setSubtitleMode(state, action: PayloadAction<SubtitleMode>) {
      state.subtitleMode = action.payload
    },
    setSubtitleLines(state, action: PayloadAction<1 | 2 | 3 | 4 | 5>) {
      state.subtitleLines = action.payload
    },
    setSubtitleOverlayLines(state, action: PayloadAction<1 | 2 | 3 | 4 | 5>) {
      state.subtitleOverlayLines = action.payload
    },
    setSubtitleFollow(state, action: PayloadAction<boolean>) {
      state.subtitleFollow = action.payload
    },
    setSubtitleBlur(state, action: PayloadAction<boolean>) {
      state.subtitleBlur = action.payload
    },
    setSubtitleTap(state, action: PayloadAction<SubtitleTap>) {
      state.subtitleTap = action.payload
    },
    setPlayerSpeed(state, action: PayloadAction<PlayerSpeed>) {
      state.playerSpeed = action.payload
    },
    setPlayerSeekSeconds(state, action: PayloadAction<PlayerSeekSeconds>) {
      state.playerSeekSeconds = action.payload
    },
    setPlayerQuality(state, action: PayloadAction<string>) {
      state.playerQuality = action.payload.trim().slice(0, 24) || 'auto'
    },
    setPlayerTheme(state, action: PayloadAction<PlayerTheme>) {
      state.playerTheme = action.payload
    },
    setPlayerUseGlobalLayout(state, action: PayloadAction<boolean>) {
      state.playerUseGlobalLayout = action.payload
    },
    setPlayerSubtitleLayout(state, action: PayloadAction<PlayerSubtitleLayout>) {
      const layout = action.payload
      state.playerSubtitleLayout = {
        x: Math.min(96, Math.max(4, layout.x)),
        y: Math.min(96, Math.max(4, layout.y)),
        fontSize: Math.min(32, Math.max(14, layout.fontSize)),
      }
    },
    setPlayerAutoplayNext(state, action: PayloadAction<boolean>) {
      state.playerAutoplayNext = action.payload
    },
    setShowRelatedVideos(state, action: PayloadAction<boolean>) {
      state.showRelatedVideos = action.payload
    },
    setShowStarterSuggestions(state, action: PayloadAction<boolean>) {
      state.showStarterSuggestions = action.payload
    },
    setWatchFeedChannelIds(state, action: PayloadAction<string[]>) {
      state.watchFeedChannelIds = [
        ...new Set(action.payload.map((id) => id.trim()).filter(Boolean)),
      ].slice(0, 200)
    },
    ignoreChannel(state, action: PayloadAction<string>) {
      const id = action.payload.trim()
      if (!id || state.ignoredChannelIds.includes(id)) return
      state.ignoredChannelIds = [...state.ignoredChannelIds, id].slice(-500)
    },
    setIgnoredChannels(state, action: PayloadAction<string[]>) {
      state.ignoredChannelIds = [...new Set(action.payload.map((id) => id.trim()).filter(Boolean))]
    },
    setPrefetchPersian(state, action: PayloadAction<boolean>) {
      state.prefetchPersian = action.payload
    },
    setPrefetchMinLevel(state, action: PayloadAction<CefrLevel>) {
      state.prefetchMinLevel = action.payload
    },
    setPrefetchLookaheadMinutes(state, action: PayloadAction<PrefetchLookaheadMinutes>) {
      state.prefetchLookaheadMinutes = action.payload
    },
    setReadingPrefetch(state, action: PayloadAction<boolean>) {
      state.readingPrefetch = action.payload
    },
    setReadingPrefetchMinLevel(state, action: PayloadAction<CefrLevel>) {
      state.readingPrefetchMinLevel = action.payload
    },
    setReadingPrefetchAheadWords(state, action: PayloadAction<ReadingPrefetchAheadWords>) {
      state.readingPrefetchAheadWords = action.payload
    },
    setWordsPerPage(state, action: PayloadAction<WordsPerPage>) {
      state.wordsPerPage = action.payload
    },
    setQueueLimit(state, action: PayloadAction<QueueLimit>) {
      state.queueLimit = action.payload
    },
    setAutoFetchMeanings(state, action: PayloadAction<boolean>) {
      state.autoFetchMeanings = action.payload
    },
    setAutoFetchBatchSize(state, action: PayloadAction<3 | 5 | 10>) {
      state.autoFetchBatchSize = action.payload
    },
    replaceSettings(_state, action: PayloadAction<Settings>) {
      // Server payloads from older versions may miss newer keys.
      const merged = normalizeSettings(action.payload)
      if (!Number.isFinite(merged.aiBatchSize)) merged.aiBatchSize = DEFAULT_SETTINGS.aiBatchSize
      else merged.aiBatchSize = Math.min(5, Math.max(1, Math.round(merged.aiBatchSize)))
      return merged
    },
  },
})

export const {
  setTheme,
  setClassicDesign,
  setThemePack,
  setAccent,
  setCustomAccent,
  setDensity,
  setCorners,
  setFontScale,
  setFontFamily,
  setContentFontFamily,
  setFontWeight,
  setContentFontWeight,
  setTextSize,
  setBackground,
  setBackgroundIntensity,
  setBackgroundAnimated,
  setCustomColor,
  resetCustomColors,
  setCardStyle,
  setMotion,
  applyAppearance,
  setShowPersian,
  setHighlightColor,
  setDefaultModel,
  setBubbleModel,
  setAskForProofread,
  setLemmaForm,
  setFlexibleFields,
  setFabLocked,
  setShowDuplicates,
  setShowQuickTheme,
  setShowQuickPersian,
  setShowQuickSignOut,
  setShowQuickAccounts,
  moveNavItem,
  setNavItemHidden,
  resetNavItems,
  setAiBatchSize,
  setTemperature,
  setThinkingLevel,
  setPromptVersion,
  setExamplesPerMeaning,
  setExampleLength,
  setExplanationSentences,
  setSubtitleMode,
  setSubtitleLines,
  setSubtitleOverlayLines,
  setSubtitleFollow,
  setSubtitleBlur,
  setSubtitleTap,
  setPlayerSpeed,
  setPlayerSeekSeconds,
  setPlayerQuality,
  setPlayerTheme,
  setPlayerUseGlobalLayout,
  setPlayerSubtitleLayout,
  setPlayerAutoplayNext,
  setShowRelatedVideos,
  setShowStarterSuggestions,
  setWatchFeedChannelIds,
  ignoreChannel,
  setIgnoredChannels,
  setPrefetchPersian,
  setPrefetchMinLevel,
  setPrefetchLookaheadMinutes,
  setReadingPrefetch,
  setReadingPrefetchMinLevel,
  setReadingPrefetchAheadWords,
  setWordsPerPage,
  setQueueLimit,
  setAutoFetchMeanings,
  setAutoFetchBatchSize,
  replaceSettings,
} = settingsSlice.actions
export const settingsReducer = settingsSlice.reducer

/** Local mirror of the settings so a refresh keeps the chosen appearance. */
export function persistSettings(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    /* private mode: settings simply do not survive a refresh */
  }
}
