import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, NAV_ITEM_IDS, normalizeSettings } from './settings'

describe('normalizeSettings', () => {
  it('fills missing keys with defaults', () => {
    expect(normalizeSettings({})).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings({ theme: 'dark' })).toMatchObject({
      theme: 'dark',
      lemmaForm: 'input',
      flexibleFields: true,
    })
  })

  it('migrates the legacy infinitive toggle', () => {
    expect(normalizeSettings({ verbsToInfinitive: true }).lemmaForm).toBe('infinitive')
    expect(normalizeSettings({ verbsToInfinitive: false }).lemmaForm).toBe('input')
  })

  it('never overrides an explicit lemma form with the legacy flag', () => {
    expect(normalizeSettings({ lemmaForm: 'base', verbsToInfinitive: true }).lemmaForm).toBe('base')
    expect(normalizeSettings({ lemmaForm: 'input', verbsToInfinitive: true }).lemmaForm).toBe(
      'input',
    )
  })

  it('defaults the library page size and keeps valid choices', () => {
    expect(normalizeSettings({}).wordsPerPage).toBe(10)
    expect(normalizeSettings({ wordsPerPage: 25 }).wordsPerPage).toBe(25)
    expect(normalizeSettings({ wordsPerPage: -1 }).wordsPerPage).toBe(-1)
  })

  it('falls back to the default page size for unknown values', () => {
    expect(normalizeSettings({ wordsPerPage: 7 as never }).wordsPerPage).toBe(10)
    expect(normalizeSettings({ wordsPerPage: undefined }).wordsPerPage).toBe(10)
  })

  it('defaults the queue limit and keeps valid choices', () => {
    expect(normalizeSettings({}).queueLimit).toBe(20)
    expect(normalizeSettings({ queueLimit: 100 }).queueLimit).toBe(100)
    expect(normalizeSettings({ queueLimit: 7 as never }).queueLimit).toBe(20)
  })

  it('defaults auto-fetch and keeps valid choices', () => {
    expect(normalizeSettings({}).autoFetchMeanings).toBe(true)
    expect(normalizeSettings({ autoFetchMeanings: false }).autoFetchMeanings).toBe(false)
    expect(normalizeSettings({ autoFetchMeanings: 'no' as never }).autoFetchMeanings).toBe(true)
    expect(normalizeSettings({}).autoFetchBatchSize).toBe(5)
    expect(normalizeSettings({ autoFetchBatchSize: 3 }).autoFetchBatchSize).toBe(3)
    expect(normalizeSettings({ autoFetchBatchSize: 10 }).autoFetchBatchSize).toBe(10)
    expect(normalizeSettings({ autoFetchBatchSize: 7 as never }).autoFetchBatchSize).toBe(5)
  })

  it('normalizes navigation order and hidden destinations', () => {
    expect(normalizeSettings({})).toMatchObject({
      navOrder: [...NAV_ITEM_IDS],
      hiddenNavItems: [],
    })

    const custom = normalizeSettings({
      navOrder: ['watch', 'library', 'watch', 'missing' as never],
      hiddenNavItems: ['lab', 'lab', 'missing' as never],
    })
    expect(custom.navOrder).toEqual([
      'watch',
      'library',
      ...NAV_ITEM_IDS.filter((id) => id !== 'watch' && id !== 'library'),
    ])
    expect(custom.hiddenNavItems).toEqual(['lab'])
  })

  it('defaults the highlight color and falls back for unknown values', () => {
    expect(normalizeSettings({}).highlightColor).toBe('yellow')
    expect(normalizeSettings({ highlightColor: 'green' }).highlightColor).toBe('green')
    expect(normalizeSettings({ highlightColor: 'orange' as never }).highlightColor).toBe('yellow')
  })

  it('defaults and validates the Persian prefetch settings', () => {
    expect(normalizeSettings({})).toMatchObject({
      prefetchPersian: true,
      prefetchMinLevel: 'B1',
      prefetchLookaheadMinutes: 2,
    })
    expect(normalizeSettings({ prefetchPersian: false }).prefetchPersian).toBe(false)
    expect(normalizeSettings({ prefetchMinLevel: 'C1' }).prefetchMinLevel).toBe('C1')
    expect(normalizeSettings({ prefetchLookaheadMinutes: 5 }).prefetchLookaheadMinutes).toBe(5)
    expect(normalizeSettings({ prefetchPersian: 'yes' as never }).prefetchPersian).toBe(true)
    expect(normalizeSettings({ prefetchMinLevel: 'D1' as never }).prefetchMinLevel).toBe('B1')
    expect(
      normalizeSettings({ prefetchLookaheadMinutes: 3 as never }).prefetchLookaheadMinutes,
    ).toBe(2)
  })

  it('defaults the bubble translation model and keeps offered models', () => {
    expect(normalizeSettings({}).bubbleModel).toBe(DEFAULT_SETTINGS.bubbleModel)
    expect(normalizeSettings({ bubbleModel: 'gemini-3.8-flash' }).bubbleModel).toBe(
      'gemini-3.8-flash',
    )
    expect(normalizeSettings({ bubbleModel: 'gpt-4o' as never }).bubbleModel).toBe(
      DEFAULT_SETTINGS.bubbleModel,
    )
  })

  it('clamps the batch size into 1-5', () => {
    expect(normalizeSettings({ aiBatchSize: 10 }).aiBatchSize).toBe(5)
    expect(normalizeSettings({ aiBatchSize: 3 }).aiBatchSize).toBe(3)
    expect(normalizeSettings({ aiBatchSize: 0 }).aiBatchSize).toBe(1)
    expect(normalizeSettings({ aiBatchSize: -2 }).aiBatchSize).toBe(1)
    expect(normalizeSettings({ aiBatchSize: 2.6 }).aiBatchSize).toBe(3)
    expect(normalizeSettings({ aiBatchSize: Number.NaN }).aiBatchSize).toBe(5)
  })

  it('clamps the temperature into 0-1 and validates the thinking level', () => {
    expect(normalizeSettings({ temperature: 0.3 }).temperature).toBe(0.3)
    expect(normalizeSettings({ temperature: 2 }).temperature).toBe(1)
    expect(normalizeSettings({ temperature: -1 }).temperature).toBe(0)
    expect(normalizeSettings({}).temperature).toBe(0.2)
    expect(normalizeSettings({ thinkingLevel: 'low' }).thinkingLevel).toBe('low')
    expect(normalizeSettings({ thinkingLevel: 'deep' as never }).thinkingLevel).toBe('medium')
  })

  it('defaults to the detailed prompt and keeps the classic choice', () => {
    expect(normalizeSettings({}).promptVersion).toBe('detailed')
    expect(normalizeSettings({ promptVersion: 'classic' }).promptVersion).toBe('classic')
    expect(normalizeSettings({ promptVersion: 'v3' as never }).promptVersion).toBe('detailed')
  })

  it('defaults video subtitles and falls back for unknown values', () => {
    expect(normalizeSettings({}).subtitleMode).toBe('overlay')
    expect(normalizeSettings({}).subtitleLines).toBe(3)
    expect(normalizeSettings({}).subtitleOverlayLines).toBe(1)
    expect(normalizeSettings({}).subtitleFollow).toBe(true)
    expect(normalizeSettings({}).subtitleBlur).toBe(true)
    expect(normalizeSettings({ subtitleMode: 'lines' }).subtitleMode).toBe('lines')
    expect(normalizeSettings({ subtitleLines: 5 }).subtitleLines).toBe(5)
    expect(normalizeSettings({ subtitleOverlayLines: 4 }).subtitleOverlayLines).toBe(4)
    expect(normalizeSettings({ subtitleFollow: false }).subtitleFollow).toBe(false)
    expect(normalizeSettings({ subtitleBlur: false }).subtitleBlur).toBe(false)
    expect(normalizeSettings({ subtitleMode: 'side' as never }).subtitleMode).toBe('overlay')
    expect(normalizeSettings({ subtitleLines: 9 as never }).subtitleLines).toBe(3)
    expect(normalizeSettings({ subtitleOverlayLines: 9 as never }).subtitleOverlayLines).toBe(1)
    expect(normalizeSettings({ subtitleFollow: 'yes' as never }).subtitleFollow).toBe(true)
    expect(normalizeSettings({ subtitleBlur: 'yes' as never }).subtitleBlur).toBe(true)
  })

  it('defaults subtitle taps and falls back for unknown values', () => {
    expect(normalizeSettings({}).subtitleTap).toBe('queue')
    expect(normalizeSettings({ subtitleTap: 'persian' }).subtitleTap).toBe('persian')
    expect(normalizeSettings({ subtitleTap: 'persian_only' }).subtitleTap).toBe('persian_only')
    expect(normalizeSettings({ subtitleTap: 'queue' }).subtitleTap).toBe('queue')
    expect(normalizeSettings({ subtitleTap: 'tap' as never }).subtitleTap).toBe('queue')
  })

  it('migrates removed tap choices to queue only', () => {
    expect(normalizeSettings({ subtitleTap: 'ask' as never }).subtitleTap).toBe('queue')
    expect(normalizeSettings({ subtitleTap: 'library_first' as never }).subtitleTap).toBe('queue')
  })

  it('defaults entry lengths and falls back for unknown values', () => {
    expect(normalizeSettings({}).examplesPerMeaning).toBe(3)
    expect(normalizeSettings({}).exampleLength).toBe('medium')
    expect(normalizeSettings({}).explanationSentences).toBe(2)
    expect(normalizeSettings({ examplesPerMeaning: 4 }).examplesPerMeaning).toBe(4)
    expect(normalizeSettings({ exampleLength: 'long' }).exampleLength).toBe('long')
    expect(normalizeSettings({ explanationSentences: 1 }).explanationSentences).toBe(1)
    expect(normalizeSettings({ examplesPerMeaning: 7 as never }).examplesPerMeaning).toBe(3)
    expect(normalizeSettings({ exampleLength: 'huge' as never }).exampleLength).toBe('medium')
    expect(normalizeSettings({ explanationSentences: 0 as never }).explanationSentences).toBe(2)
  })

  it('ships the modern appearance defaults', () => {
    expect(normalizeSettings({})).toMatchObject({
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
      cardStyle: 'elevated',
      motion: 'full',
    })
  })

  it('keeps valid appearance choices and falls back for unknown ones', () => {
    expect(
      normalizeSettings({
        themePack: 'forest',
        accent: 'emerald',
        density: 'airy',
        corners: 'round',
        fontScale: 'large',
        fontFamily: 'space-grotesk',
        contentFontFamily: 'lora',
        fontWeight: 'medium',
        contentFontWeight: 'semibold',
        textSize: 'xlarge',
        background: 'aurora',
        cardStyle: 'glass',
        motion: 'reduced',
      }),
    ).toMatchObject({
      themePack: 'forest',
      accent: 'emerald',
      density: 'airy',
      corners: 'round',
      fontScale: 'large',
      fontFamily: 'space-grotesk',
      contentFontFamily: 'lora',
      fontWeight: 'medium',
      contentFontWeight: 'semibold',
      textSize: 'xlarge',
      background: 'aurora',
      cardStyle: 'glass',
      motion: 'reduced',
    })

    expect(
      normalizeSettings({
        theme: 'neon' as never,
        themePack: 'neon' as never,
        accent: 'neon' as never,
        density: 'huge' as never,
        corners: 'blob' as never,
        fontScale: 'giant' as never,
        fontFamily: 'comic' as never,
        contentFontFamily: 'papyrus' as never,
        fontWeight: 'heavy' as never,
        contentFontWeight: 'heavy' as never,
        textSize: 'enormous' as never,
        background: 'stars' as never,
        cardStyle: 'neon' as never,
        motion: 'spin' as never,
      }),
    ).toMatchObject({
      theme: 'dark',
      themePack: 'porcelain',
      accent: 'iris',
      density: 'cozy',
      corners: 'soft',
      fontScale: 'default',
      fontFamily: 'inter',
      contentFontFamily: 'manrope',
      fontWeight: 'regular',
      contentFontWeight: 'medium',
      textSize: 'default',
      background: 'plain',
      cardStyle: 'elevated',
      motion: 'full',
    })
  })

  it('accepts a valid custom accent and normalises it to lower case', () => {
    expect(normalizeSettings({ accent: 'custom', customAccent: '#AABBCC' }).customAccent).toBe(
      '#aabbcc',
    )
    expect(normalizeSettings({ customAccent: 'red' as never }).customAccent).toBe('#5f66c8')
    expect(normalizeSettings({ customAccent: '#fff' as never }).customAccent).toBe('#5f66c8')
  })

  it('keeps the classic-design switch boolean and defaults it off', () => {
    expect(normalizeSettings({}).classicDesign).toBe(false)
    expect(normalizeSettings({ classicDesign: true }).classicDesign).toBe(true)
    expect(normalizeSettings({ classicDesign: 'yes' as never }).classicDesign).toBe(false)
  })

  it('defaults the background treatment and clamps its intensity', () => {
    expect(normalizeSettings({})).toMatchObject({
      backgroundIntensity: 1,
      backgroundAnimated: false,
    })
    expect(normalizeSettings({ backgroundIntensity: 2 }).backgroundIntensity).toBe(1.5)
    expect(normalizeSettings({ backgroundIntensity: 0 }).backgroundIntensity).toBe(0.2)
    expect(normalizeSettings({ backgroundIntensity: 'loud' as never }).backgroundIntensity).toBe(1)
    expect(normalizeSettings({ backgroundAnimated: false }).backgroundAnimated).toBe(false)
    expect(normalizeSettings({ backgroundAnimated: 'no' as never }).backgroundAnimated).toBe(false)
  })

  it('keeps only valid custom colour overrides and normalises their case', () => {
    expect(normalizeSettings({ customBackground: '#ABC123' }).customBackground).toBe('#abc123')
    expect(normalizeSettings({ customSurface: 'white' as never }).customSurface).toBe('')
    expect(normalizeSettings({ customText: '#fff' as never }).customText).toBe('')
    expect(normalizeSettings({ customBorder: ' #112233 ' }).customBorder).toBe('#112233')
  })

  it('defaults global player settings and clamps the subtitle layout', () => {
    expect(normalizeSettings({})).toMatchObject({
      playerSpeed: 1,
      playerQuality: 'auto',
      playerTheme: 'app',
      playerUseGlobalLayout: true,
      playerAutoplayNext: false,
      showRelatedVideos: true,
      showStarterSuggestions: true,
      playerSubtitleLayout: { x: 50, y: 84, fontSize: 18 },
    })
    expect(normalizeSettings({ playerSpeed: 1.5 }).playerSpeed).toBe(1.5)
    expect(normalizeSettings({ playerSpeed: 3 as never }).playerSpeed).toBe(1)
    expect(normalizeSettings({ playerQuality: ' 720p ' }).playerQuality).toBe('720p')
    expect(normalizeSettings({ playerQuality: '' as never }).playerQuality).toBe('auto')
    expect(normalizeSettings({ playerTheme: 'midnight' }).playerTheme).toBe('midnight')
    expect(normalizeSettings({ playerTheme: 'neon' as never }).playerTheme).toBe('app')
    expect(normalizeSettings({ playerAutoplayNext: true }).playerAutoplayNext).toBe(true)
    expect(normalizeSettings({ showRelatedVideos: false }).showRelatedVideos).toBe(false)
    expect(normalizeSettings({ showRelatedVideos: 'no' as never }).showRelatedVideos).toBe(true)
    expect(normalizeSettings({ showStarterSuggestions: false }).showStarterSuggestions).toBe(false)
    expect(
      normalizeSettings({ showStarterSuggestions: 'no' as never }).showStarterSuggestions,
    ).toBe(true)
    expect(
      normalizeSettings({
        playerSubtitleLayout: { x: 120, y: -4, fontSize: 80 },
      }).playerSubtitleLayout,
    ).toEqual({ x: 96, y: 4, fontSize: 32 })
  })

  it('defaults the latest-per-channel feed and cleans its channel list', () => {
    expect(normalizeSettings({}).watchFeedChannelIds).toEqual([])
    expect(
      normalizeSettings({
        watchFeedChannelIds: [' UC1 ', 'UC1', '', 'UC2', 7 as never],
      }).watchFeedChannelIds,
    ).toEqual(['UC1', 'UC2'])
    expect(normalizeSettings({ watchFeedChannelIds: 'UC1' as never }).watchFeedChannelIds).toEqual(
      [],
    )
  })

  it('cleans up ignored channels into a unique, trimmed list', () => {
    expect(normalizeSettings({}).ignoredChannelIds).toEqual([])
    expect(
      normalizeSettings({
        ignoredChannelIds: [' UC1 ', 'UC1', '', 'UC2', 7 as never],
      }).ignoredChannelIds,
    ).toEqual(['UC1', 'UC2'])
    expect(normalizeSettings({ ignoredChannelIds: 'UC1' as never }).ignoredChannelIds).toEqual([])
  })
})
