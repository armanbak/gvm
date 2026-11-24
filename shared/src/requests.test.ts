import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from './settings'
import { listQueryParams, listQuerySchema, wordActionResultSchema } from './requests'

describe('listQueryParams', () => {
  it('keeps only the filters that were actually set', () => {
    const query = listQuerySchema.parse({ q: 'bahn', type: 'verb', cursor: '20' })
    expect(listQueryParams(query)).toEqual({ q: 'bahn', type: 'verb', cursor: '20' })
  })

  it('drops empty values so a blank filter never reaches the url', () => {
    expect(listQueryParams({ q: '', type: undefined, limit: 50 })).toEqual({ limit: '50' })
  })
})

describe('wordActionResultSchema', () => {
  it('accepts a real result and rejects negative counts', () => {
    expect(wordActionResultSchema.safeParse({ affected: 3, deleted: 1, unlinked: 2 }).success).toBe(
      true,
    )
    expect(
      wordActionResultSchema.safeParse({ affected: -1, deleted: 0, unlinked: 0 }).success,
    ).toBe(false)
  })
})

describe('settings shape', () => {
  it('ships a complete default profile', () => {
    expect(Object.keys(DEFAULT_SETTINGS).sort()).toEqual([
      'accent',
      'aiBatchSize',
      'askForProofread',
      'autoFetchBatchSize',
      'autoFetchMeanings',
      'background',
      'backgroundAnimated',
      'backgroundIntensity',
      'bubbleModel',
      'cardStyle',
      'classicDesign',
      'contentFontFamily',
      'contentFontWeight',
      'corners',
      'customAccent',
      'customBackground',
      'customBorder',
      'customSurface',
      'customText',
      'defaultModel',
      'density',
      'exampleLength',
      'examplesPerMeaning',
      'explanationSentences',
      'fabLocked',
      'flexibleFields',
      'fontFamily',
      'fontScale',
      'fontWeight',
      'formHints',
      'hiddenNavItems',
      'highlightColor',
      'ignoredChannelIds',
      'lemmaForm',
      'motion',
      'navOrder',
      'playerAutoplayNext',
      'playerQuality',
      'playerSeekSeconds',
      'playerSpeed',
      'playerSubtitleLayout',
      'playerTheme',
      'playerUseGlobalLayout',
      'prefetchLookaheadMinutes',
      'prefetchMinLevel',
      'prefetchPersian',
      'promptVersion',
      'queueLimit',
      'readingPrefetch',
      'readingPrefetchAheadWords',
      'readingPrefetchMinLevel',
      'showDuplicates',
      'showPersian',
      'showQuickAccounts',
      'showQuickPersian',
      'showQuickSignOut',
      'showQuickTheme',
      'showRelatedVideos',
      'showStarterSuggestions',
      'subtitleBlur',
      'subtitleFollow',
      'subtitleLines',
      'subtitleMode',
      'subtitleOverlayLines',
      'subtitleTap',
      'temperature',
      'textSize',
      'theme',
      'themePack',
      'thinkingLevel',
      'watchFeedChannelIds',
      'wordsPerPage',
    ])
  })
})
