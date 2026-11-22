import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react'
import type {
  AiCompareResponse,
  AiExamGuide,
  AiExamInvalid,
  AiExamPack,
  AiExtractResponse,
  AiGrammarInvalid,
  AiGrammarResponse,
  AiImage,
  AiInvalidWord,
  AiAudio,
  AiReadingResponse,
  AiRequest,
  AiReviewInvalid,
  AiReviewResponse,
  AiSpeechInvalid,
  AiSpeechResponse,
  AiSpeakingPrompt,
  AiWritingPrompt,
  AiSlot,
  AiWord,
  BackupImport,
  BookChapter,
  BookChapterMeta,
  BookCatalogHit,
  BookHighlight,
  ExtractColor,
  ExtractMarking,
  BookHighlightInput,
  BookHighlightUpdate,
  BookProgress,
  BookProgressInput,
  BookSearchHit,
  CatalogBook,
  CaptionTrack,
  Category,
  CommitResult,
  ExportQuery,
  ExportWrapper,
  ExamLevel,
  ExamModule,
  ExamProvider,
  FollowChannelRequest,
  FollowedChannel,
  ImportCommit,
  ImportBookInput,
  ImportCounts,
  LibraryVideo,
  ListQuery,
  PersianBatchItem,
  PlaylistVideo,
  SavedExamGuide,
  SavedExamPack,
  SavedGrammar,
  SavedPlaylist,
  SavedReadingText,
  SaveExamGuideInput,
  SaveExamPackInput,
  SaveGrammarInput,
  SaveReadingTextInput,
  Section,
  Settings,
  SpeechMode,
  ShelfBook,
  StoredWord,
  TranslationResponse,
  User,
  VideoGroup,
  VideoMetadata,
  WatchHistoryInput,
  WatchHistoryItem,
  Word,
  WordAction,
  WordActionResult,
  WordPage,
  YoutubeChannelPage,
  YoutubeChannelSummary,
  YoutubeHome,
  YoutubeHomeQuery,
  YoutubeSearchFilters,
  YoutubeSearchPage,
  YoutubeSearchType,
  YoutubeSuggestions,
  YoutubeVideoSummary,
} from '@wortschatz/shared'
import { DEFAULT_MODEL_ID, exportQueryParams, listQueryParams } from '@wortschatz/shared'
import {
  knownInteractiveKeySlot,
  nextInteractiveKeyOffset,
  rememberInteractiveKeySlot,
} from '../ai/keyRotation'

/**
 * Same-origin in production (the worker serves the SPA and the API), but tests
 * point it at an absolute URL because node's Request cannot resolve a relative
 * one against jsdom's location.
 */
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api'

/**
 * The single RTK Query slice. Everything the app knows about the server goes
 * through here, so cache tags, the CSRF header and the `/api` base URL live in
 * exactly one place.
 */
export const apiSlice = createApi({
  reducerPath: 'api',
  baseQuery: fetchBaseQuery({
    baseUrl: API_BASE,
    prepareHeaders: (headers) => {
      // The worker's CSRF guard rejects mutating requests without it.
      headers.set('X-Requested-With', 'wortschatz')
      return headers
    },
  }),
  tagTypes: [
    'Users',
    'Session',
    'Categories',
    'Sections',
    'Words',
    'Grammar',
    'Books',
    'ExamGuides',
    'ExamPacks',
    'ReadingTexts',
    'VideoLibrary',
    'Playlists',
    'YoutubeHome',
    'FollowedChannels',
    'YoutubeChannel',
    'WatchHistory',
  ],
  endpoints: (builder) => ({
    /* ---------- account ---------- */
    listUsers: builder.query<{ users: User[] }, void>({
      query: () => '/users',
      providesTags: ['Users'],
    }),
    createUser: builder.mutation<{ user: User }, { name: string }>({
      query: (body) => ({ url: '/users', method: 'POST', body }),
      invalidatesTags: ['Users', 'Session'],
    }),
    loginAs: builder.mutation<{ user: User }, string>({
      query: (id) => ({ url: `/users/${encodeURIComponent(id)}/login`, method: 'POST' }),
      invalidatesTags: ['Session', 'Users'],
    }),
    getSession: builder.query<{ user: User }, void>({
      query: () => '/me',
      providesTags: ['Session'],
    }),
    saveSettings: builder.mutation<{ user: User }, Settings>({
      query: (settings) => ({ url: '/me', method: 'PUT', body: settings }),
      invalidatesTags: ['Session'],
    }),
    deleteAccount: builder.mutation<{ ok: boolean }, { name: string }>({
      query: (body) => ({ url: '/me', method: 'DELETE', body }),
      invalidatesTags: ['Users', 'Session'],
    }),
    signOut: builder.mutation<{ ok: boolean }, void>({
      query: () => ({ url: '/me/logout', method: 'POST' }),
      invalidatesTags: ['Session', 'Users'],
    }),

    /* ---------- categories and sections ---------- */
    listCategories: builder.query<{ categories: Category[] }, void>({
      query: () => '/categories',
      providesTags: ['Categories'],
    }),
    createCategory: builder.mutation<{ category: Category }, { name: string; color: string }>({
      query: (body) => ({ url: '/categories', method: 'POST', body }),
      invalidatesTags: ['Categories'],
    }),
    updateCategory: builder.mutation<
      { category: Category },
      { id: string; name?: string; color?: string; sortOrder?: number }
    >({
      query: ({ id, ...patch }) => ({ url: `/categories/${id}`, method: 'PUT', body: patch }),
      invalidatesTags: ['Categories'],
    }),
    deleteCategory: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/categories/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Categories', 'Sections'],
    }),
    listSections: builder.query<{ sections: Section[] }, void>({
      query: () => '/sections',
      providesTags: ['Sections'],
    }),
    createSection: builder.mutation<{ section: Section }, { categoryId: string; name: string }>({
      query: (body) => ({ url: '/sections', method: 'POST', body }),
      invalidatesTags: ['Sections'],
    }),
    updateSection: builder.mutation<
      { section: Section },
      { id: string; categoryId?: string; name?: string; sortOrder?: number }
    >({
      query: ({ id, ...patch }) => ({ url: `/sections/${id}`, method: 'PUT', body: patch }),
      invalidatesTags: ['Sections'],
    }),
    deleteSection: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/sections/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Sections', 'Words'],
    }),
    reorderSections: builder.mutation<
      { sections: Section[] },
      { categoryId: string; sectionIds: string[] }
    >({
      query: (body) => ({ url: '/sections/reorder', method: 'POST', body }),
      invalidatesTags: ['Sections'],
    }),

    /* ---------- words ---------- */
    listWords: builder.query<WordPage, ListQuery>({
      query: (query) => ({ url: '/words', params: listQueryParams(query) }),
      providesTags: ['Words'],
    }),
    getWord: builder.query<{ word: StoredWord }, string>({
      query: (id) => `/words/${encodeURIComponent(id)}`,
      providesTags: (_result, _error, id) => [{ type: 'Words' as const, id }],
    }),
    createWord: builder.mutation<
      { word: StoredWord },
      { word: Word; sectionIds: string[]; categoryIds?: string[] }
    >({
      query: (body) => ({ url: '/words', method: 'POST', body }),
      invalidatesTags: ['Words'],
    }),
    updateWord: builder.mutation<{ word: StoredWord }, { id: string; word: Word }>({
      query: ({ id, word }) => ({ url: `/words/${id}`, method: 'PUT', body: word }),
      invalidatesTags: ['Words'],
    }),
    deleteWord: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/words/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Words'],
    }),
    importBackup: builder.mutation<ImportCounts, BackupImport>({
      query: (body) => ({ url: '/backup', method: 'POST', body }),
      invalidatesTags: ['Words', 'Categories', 'Sections'],
    }),
    /* ---------- import and export ---------- */
    exportLibrary: builder.query<ExportWrapper, ExportQuery>({
      query: (query) => ({ url: '/export', params: exportQueryParams(query) }),
    }),
    importCommit: builder.mutation<CommitResult, ImportCommit>({
      query: (body) => ({ url: '/import/commit', method: 'POST', body }),
      invalidatesTags: ['Words', 'Categories', 'Sections'],
    }),
    importRestore: builder.mutation<CommitResult, { backup: ExportWrapper }>({
      query: (body) => ({ url: '/import/restore', method: 'POST', body }),
      invalidatesTags: ['Words', 'Categories', 'Sections'],
    }),
    listExistingWords: builder.query<
      {
        words: {
          key: string
          id: string
          lemma: string
          sectionIds?: string[]
          categoryIds?: string[]
        }[]
      },
      void
    >({
      query: () => '/import/existing',
      providesTags: ['Words'],
    }),
    generateWords: builder.mutation<
      { words: AiWord[]; invalid?: AiInvalidWord[]; slot?: AiSlot },
      AiRequest
    >({
      query: (body) => ({ url: '/ai', method: 'POST', body }),
    }),
    generatePersianOnly: builder.mutation<
      {
        persian: string | null
        persianNote?: string | null
        lemma?: string | null
        formNote?: string | null
        slot?: AiSlot
      },
      {
        selection: string
        context?: string
        cue?: string
        model?: string
        /** Ask the AI for the base form/lemma and particle/preposition notes. */
        formHints?: boolean
        /** Override the rotating key slot; normally supplied automatically. */
        keyOffset?: number
      }
    >({
      query: (body) => {
        const model = body.model ?? DEFAULT_MODEL_ID
        return {
          url: '/ai',
          method: 'POST',
          // Start on the slot that last answered for this model when one is
          // remembered; a cold session falls back to the rotating slot so taps
          // still spread across keys.
          body: {
            task: 'persian_only',
            ...body,
            keyOffset:
              body.keyOffset ?? knownInteractiveKeySlot(model) ?? nextInteractiveKeyOffset(),
          },
        }
      },
      async onQueryStarted(body, { queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          if (typeof data.slot?.index === 'number') {
            rememberInteractiveKeySlot(body.model ?? DEFAULT_MODEL_ID, data.slot.index)
          }
        } catch {
          // A failed tap keeps the last good slot; the worker skips cooling keys.
        }
      },
    }),
    generatePersianBatch: builder.mutation<
      { items: PersianBatchItem[]; invalid?: []; slot?: AiSlot },
      {
        words: string[]
        contexts: string[]
        cues?: string[]
        model?: string
        /** Ask the AI for the base form/lemma and particle/preposition notes. */
        formHints?: boolean
        batchIndex?: number
        keyOffset?: number
      }
    >({
      query: (body) => ({ url: '/ai', method: 'POST', body: { task: 'persian_batch', ...body } }),
    }),
    getCaptions: builder.query<
      {
        videoId: string
        title: string
        track: CaptionTrack
        meta: VideoMetadata | null
        cached: boolean
      },
      string
    >({
      query: (videoId) => `/captions/${encodeURIComponent(videoId)}`,
    }),
    getPlaylist: builder.query<
      {
        playlistId: string
        title: string | null
        videos: PlaylistVideo[]
        nextCursor: string | null
        thumbnailUrl?: string | null
        channelId?: string | null
        channelTitle?: string | null
        videoCountText?: string | null
      },
      { id: string; q?: string; limit?: number; cursor?: string | null }
    >({
      query: ({ id, q, limit, cursor }) => ({
        url: `/captions/playlist/${encodeURIComponent(id)}`,
        params: {
          ...(q ? { q } : {}),
          ...(limit ? { limit: String(limit) } : {}),
          ...(cursor ? { cursor } : {}),
        },
      }),
    }),
    listPlaylists: builder.query<{ playlists: SavedPlaylist[] }, void>({
      query: () => '/playlists',
      providesTags: ['Playlists'],
    }),
    savePlaylist: builder.mutation<
      { playlist: SavedPlaylist },
      {
        playlistId: string
        title?: string
        groupId?: string
        groupName?: string
        thumbnailUrl?: string
        channelId?: string
        channelTitle?: string
        videoCountText?: string
      }
    >({
      query: (body) => ({ url: '/playlists', method: 'POST', body }),
      invalidatesTags: ['Playlists', 'VideoLibrary', 'Categories'],
    }),
    importPlaylistVideos: builder.mutation<
      { added: number; skipped: number },
      { id: string; groupId: string; videos: { videoId: string; title: string }[] }
    >({
      query: ({ id, ...body }) => ({
        url: `/playlists/${encodeURIComponent(id)}/import`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['VideoLibrary'],
    }),
    deletePlaylist: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/playlists/${encodeURIComponent(id)}`, method: 'DELETE' }),
      invalidatesTags: ['Playlists'],
    }),

    /* ---------- anonymous YouTube hub ---------- */
    getYoutubeHome: builder.query<YoutubeHome, YoutubeHomeQuery | void>({
      query: (args) => ({
        url: '/youtube/home',
        params: args?.channelIds?.length ? { channels: args.channelIds.join(',') } : {},
      }),
      providesTags: ['YoutubeHome'],
      // The feed changes slowly; keep it warm across a browsing session so
      // coming back from a video does not trigger another RSS fan-out.
      keepUnusedDataFor: 15 * 60,
    }),
    searchYoutube: builder.query<
      YoutubeSearchPage,
      { q: string; type: YoutubeSearchType; cursor?: string | null } & YoutubeSearchFilters
    >({
      query: ({ q, type, cursor, sort, uploaded, duration }) => ({
        url: '/youtube/search',
        params: {
          q,
          type,
          ...(cursor ? { cursor } : {}),
          ...(sort ? { sort } : {}),
          ...(uploaded ? { uploaded } : {}),
          ...(duration ? { duration } : {}),
        },
      }),
    }),
    getYoutubeSuggestions: builder.query<YoutubeSuggestions, string>({
      query: (q) => ({ url: '/youtube/suggest', params: { q } }),
    }),
    listFollowedChannels: builder.query<{ channels: FollowedChannel[] }, void>({
      query: () => '/youtube/channels',
      providesTags: ['FollowedChannels'],
    }),
    resolveYoutubeChannel: builder.query<{ channel: YoutubeChannelSummary }, string>({
      query: (q) => ({ url: '/youtube/resolve-channel', params: { q } }),
    }),
    followChannel: builder.mutation<{ channel: FollowedChannel }, FollowChannelRequest>({
      query: (body) => ({ url: '/youtube/channels', method: 'POST', body }),
      invalidatesTags: ['YoutubeHome', 'FollowedChannels', 'YoutubeChannel'],
    }),
    followStarterChannels: builder.mutation<{ channels: FollowedChannel[]; added: number }, void>({
      query: () => ({ url: '/youtube/channels/follow-starter', method: 'POST' }),
      invalidatesTags: ['YoutubeHome', 'FollowedChannels', 'YoutubeChannel'],
    }),
    unfollowChannel: builder.mutation<{ ok: boolean }, string>({
      query: (channelId) => ({
        url: `/youtube/channels/${encodeURIComponent(channelId)}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['YoutubeHome', 'FollowedChannels', 'YoutubeChannel'],
    }),
    getYoutubeChannel: builder.query<
      YoutubeChannelPage,
      { channelId: string; tab?: 'videos' | 'playlists'; cursor?: string | null }
    >({
      query: ({ channelId, tab = 'videos', cursor }) => ({
        url: `/youtube/channel/${encodeURIComponent(channelId)}`,
        params: { tab, ...(cursor ? { cursor } : {}) },
      }),
      providesTags: ['YoutubeChannel'],
    }),
    getRelatedVideos: builder.query<{ videos: YoutubeVideoSummary[] }, string>({
      query: (videoId) => `/youtube/related/${encodeURIComponent(videoId)}`,
    }),
    getYoutubeHistory: builder.query<{ items: WatchHistoryItem[] }, void>({
      query: () => '/youtube/history',
      providesTags: ['WatchHistory'],
    }),
    saveWatchProgress: builder.mutation<{ item: WatchHistoryItem }, WatchHistoryInput>({
      query: (body) => ({ url: '/youtube/history', method: 'POST', body }),
      invalidatesTags: ['WatchHistory', 'YoutubeHome'],
    }),
    deleteHistoryItem: builder.mutation<{ ok: boolean }, string>({
      query: (videoId) => ({
        url: `/youtube/history/${encodeURIComponent(videoId)}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['WatchHistory', 'YoutubeHome'],
    }),
    clearWatchHistory: builder.mutation<{ ok: boolean }, void>({
      query: () => ({ url: '/youtube/history', method: 'DELETE' }),
      invalidatesTags: ['WatchHistory', 'YoutubeHome'],
    }),
    listLibrary: builder.query<{ groups: (VideoGroup & { videos: LibraryVideo[] })[] }, void>({
      query: () => '/videos/library',
      providesTags: ['VideoLibrary'],
    }),
    createVideoGroup: builder.mutation<{ group: VideoGroup }, { name: string }>({
      query: (body) => ({ url: '/videos/groups', method: 'POST', body }),
      invalidatesTags: ['VideoLibrary', 'Categories'],
    }),
    renameVideoGroup: builder.mutation<{ group: VideoGroup }, { id: string; name: string }>({
      query: ({ id, name }) => ({
        url: `/videos/groups/${encodeURIComponent(id)}`,
        method: 'PUT',
        body: { name },
      }),
      invalidatesTags: ['VideoLibrary', 'Categories'],
    }),
    deleteVideoGroup: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/videos/groups/${encodeURIComponent(id)}`, method: 'DELETE' }),
      invalidatesTags: ['VideoLibrary', 'Categories', 'Sections'],
    }),
    createLibraryVideo: builder.mutation<
      { video: LibraryVideo },
      {
        groupId: string
        videoId: string
        title: string
        thumbnailUrl?: string
        channelId?: string | null
        channelTitle?: string
        durationText?: string | null
      }
    >({
      query: (body) => ({ url: '/videos/videos', method: 'POST', body }),
      invalidatesTags: ['VideoLibrary'],
    }),
    updateLibraryVideo: builder.mutation<
      { video: LibraryVideo },
      { id: string; title?: string; groupId?: string }
    >({
      query: ({ id, ...patch }) => ({
        url: `/videos/videos/${encodeURIComponent(id)}`,
        method: 'PUT',
        body: patch,
      }),
      invalidatesTags: ['VideoLibrary', 'Sections'],
    }),
    deleteLibraryVideo: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/videos/videos/${encodeURIComponent(id)}`, method: 'DELETE' }),
      invalidatesTags: ['VideoLibrary'],
    }),
    reviewText: builder.mutation<
      { review: AiReviewResponse; invalid?: AiReviewInvalid[]; slot?: AiSlot },
      { text?: string; image?: AiImage; targetLevel: string; model?: string }
    >({
      query: (body) => ({ url: '/ai', method: 'POST', body: { task: 'review_text', ...body } }),
    }),
    speakReview: builder.mutation<
      { speech: AiSpeechResponse; invalid?: AiSpeechInvalid[]; slot?: AiSlot },
      {
        audio: AiAudio
        speechMode: SpeechMode
        speechTarget?: string
        examTheme?: string
        examLevel: ExamLevel
        examProvider: ExamProvider
        model?: string
      }
    >({
      query: (body) => ({ url: '/ai', method: 'POST', body: { task: 'speak_review', ...body } }),
    }),
    explainGrammar: builder.mutation<
      { grammar: AiGrammarResponse; invalid?: AiGrammarInvalid[]; slot?: AiSlot },
      { grammar: string; targetLevel?: string; model?: string }
    >({
      query: (body) => ({ url: '/ai', method: 'POST', body: { task: 'explain_grammar', ...body } }),
    }),
    listGrammar: builder.query<{ entries: SavedGrammar[] }, void>({
      query: () => '/grammar',
      providesTags: ['Grammar'],
    }),
    getGrammar: builder.query<{ entry: SavedGrammar }, string>({
      query: (id) => `/grammar/${encodeURIComponent(id)}`,
      providesTags: (_result, _error, id) => [{ type: 'Grammar' as const, id }],
    }),
    saveGrammar: builder.mutation<{ entry: SavedGrammar }, SaveGrammarInput>({
      query: (body) => ({ url: '/grammar', method: 'POST', body }),
      invalidatesTags: ['Grammar'],
    }),
    deleteGrammar: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/grammar/${encodeURIComponent(id)}`, method: 'DELETE' }),
      invalidatesTags: ['Grammar'],
    }),

    /* ---------- reading room ---------- */
    getBookCatalog: builder.query<{ books: CatalogBook[] }, void>({
      query: () => '/books/catalog',
    }),
    searchBookCatalog: builder.query<{ books: BookCatalogHit[] }, { q?: string; level?: string }>({
      query: ({ q = '', level }) => {
        const params = new URLSearchParams()
        if (q.trim()) params.set('q', q.trim())
        if (level) params.set('level', level)
        const query = params.toString()
        return `/books/catalog/search${query ? `?${query}` : ''}`
      },
    }),
    listBooks: builder.query<{ books: ShelfBook[] }, void>({
      query: () => '/books',
      providesTags: [{ type: 'Books', id: 'LIST' }],
    }),
    addGutenbergBook: builder.mutation<{ book: ShelfBook }, { ref: string }>({
      query: (body) => ({ url: '/books/gutenberg', method: 'POST', body }),
      invalidatesTags: ['Books'],
    }),
    importBook: builder.mutation<{ book: ShelfBook }, ImportBookInput>({
      query: (body) => ({ url: '/books/import', method: 'POST', body }),
      invalidatesTags: ['Books'],
    }),
    getBook: builder.query<
      { book: ShelfBook; chapters: BookChapterMeta[]; highlights: BookHighlight[] },
      string
    >({
      query: (bookKey) => `/books/${encodeURIComponent(bookKey)}`,
      providesTags: (_result, _error, bookKey) => [{ type: 'Books' as const, id: bookKey }],
    }),
    getBookChapter: builder.query<{ chapter: BookChapter }, { bookKey: string; index: number }>({
      query: ({ bookKey, index }) =>
        `/books/${encodeURIComponent(bookKey)}/chapters/${encodeURIComponent(String(index))}`,
    }),
    searchBook: builder.query<{ hits: BookSearchHit[] }, { bookKey: string; q: string }>({
      query: ({ bookKey, q }) => ({
        url: `/books/${encodeURIComponent(bookKey)}/search`,
        params: { q },
      }),
    }),
    saveBookProgress: builder.mutation<
      { progress: BookProgress },
      { bookKey: string } & BookProgressInput
    >({
      query: ({ bookKey, ...body }) => ({
        url: `/books/${encodeURIComponent(bookKey)}/progress`,
        method: 'PUT',
        body,
      }),
      // Refresh the shelf percentage without refetching the open chapter detail.
      invalidatesTags: [{ type: 'Books', id: 'LIST' }],
    }),
    addBookHighlight: builder.mutation<
      { highlight: BookHighlight },
      { bookKey: string } & BookHighlightInput
    >({
      query: ({ bookKey, ...body }) => ({
        url: `/books/${encodeURIComponent(bookKey)}/highlights`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Books'],
    }),
    updateBookHighlight: builder.mutation<
      { highlight: BookHighlight },
      { id: string } & BookHighlightUpdate
    >({
      query: ({ id, ...body }) => ({
        url: `/books/highlights/${encodeURIComponent(id)}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['Books'],
    }),
    deleteBookHighlight: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/books/highlights/${encodeURIComponent(id)}`, method: 'DELETE' }),
      invalidatesTags: ['Books'],
    }),
    removeBook: builder.mutation<{ ok: boolean }, string>({
      query: (bookKey) => ({ url: `/books/${encodeURIComponent(bookKey)}`, method: 'DELETE' }),
      invalidatesTags: ['Books'],
    }),
    translateText: builder.mutation<
      { translation: TranslationResponse; invalid?: []; slot?: AiSlot },
      { text: string; model?: string }
    >({
      query: (body) => ({ url: '/ai', method: 'POST', body: { task: 'translate_text', ...body } }),
    }),
    compareWords: builder.mutation<
      { comparison: AiCompareResponse; invalid?: []; slot?: AiSlot },
      { words: string[]; model?: string }
    >({
      query: (body) => ({ url: '/ai', method: 'POST', body: { task: 'compare_words', ...body } }),
    }),
    extractWords: builder.mutation<
      { extraction: AiExtractResponse; invalid?: []; slot?: AiSlot },
      {
        image: AiImage
        marking?: ExtractMarking
        markingColor?: ExtractColor
        model?: string
      }
    >({
      query: (body) => ({ url: '/ai', method: 'POST', body: { task: 'extract_words', ...body } }),
    }),
    generateReadingText: builder.mutation<
      { reading: AiReadingResponse; invalid?: []; slot?: AiSlot },
      { readingLevel: string; readingTopic?: string; model?: string }
    >({
      query: (body) => ({ url: '/ai', method: 'POST', body: { task: 'reading_text', ...body } }),
    }),
    generateWritingPrompt: builder.mutation<
      { writing: AiWritingPrompt; invalid?: []; slot?: AiSlot },
      { examLevel: string; writingTopic?: string; model?: string }
    >({
      query: (body) => ({ url: '/ai', method: 'POST', body: { task: 'writing_prompt', ...body } }),
    }),
    generateSpeakingPrompt: builder.mutation<
      { speaking: AiSpeakingPrompt; invalid?: []; slot?: AiSlot },
      { examLevel: string; speakingTopic?: string; model?: string }
    >({
      query: (body) => ({ url: '/ai', method: 'POST', body: { task: 'speaking_prompt', ...body } }),
    }),

    /* ---------- saved reading texts ---------- */
    listSavedReadingTexts: builder.query<{ saved: SavedReadingText[] }, void>({
      query: () => '/reading-texts',
      providesTags: ['ReadingTexts'],
    }),
    getSavedReadingText: builder.query<{ saved: SavedReadingText }, string>({
      query: (id) => `/reading-texts/${encodeURIComponent(id)}`,
      providesTags: (_result, _error, id) => [{ type: 'ReadingTexts' as const, id }],
    }),
    saveReadingText: builder.mutation<{ saved: SavedReadingText }, SaveReadingTextInput>({
      query: (body) => ({ url: '/reading-texts', method: 'POST', body }),
      invalidatesTags: ['ReadingTexts', 'Sections', 'Categories'],
    }),
    deleteReadingText: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/reading-texts/${encodeURIComponent(id)}`, method: 'DELETE' }),
      invalidatesTags: ['ReadingTexts', 'Sections', 'Categories'],
    }),

    /* ---------- exam preparation ---------- */
    generateExamGuide: builder.mutation<
      { guide: AiExamGuide; invalid?: AiExamInvalid[]; slot?: AiSlot },
      { examProvider: ExamProvider; examLevel: ExamLevel; examModule?: ExamModule; model?: string }
    >({
      query: (body) => ({ url: '/ai', method: 'POST', body: { task: 'exam_guide', ...body } }),
    }),
    generateExamQuestions: builder.mutation<
      { pack: AiExamPack; invalid?: AiExamInvalid[]; slot?: AiSlot },
      {
        examProvider: ExamProvider
        examLevel: ExamLevel
        examTheme: string
        examModule?: ExamModule
        questionCount?: number
        model?: string
      }
    >({
      query: (body) => ({ url: '/ai', method: 'POST', body: { task: 'exam_questions', ...body } }),
    }),
    listExamGuides: builder.query<{ guides: SavedExamGuide[] }, void>({
      query: () => '/exams/guides',
      providesTags: ['ExamGuides'],
    }),
    getExamGuide: builder.query<{ guide: SavedExamGuide }, string>({
      query: (id) => `/exams/guides/${encodeURIComponent(id)}`,
      providesTags: (_result, _error, id) => [{ type: 'ExamGuides' as const, id }],
    }),
    saveExamGuide: builder.mutation<{ guide: SavedExamGuide }, SaveExamGuideInput>({
      query: (body) => ({ url: '/exams/guides', method: 'POST', body }),
      invalidatesTags: ['ExamGuides'],
    }),
    deleteExamGuide: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/exams/guides/${encodeURIComponent(id)}`, method: 'DELETE' }),
      invalidatesTags: ['ExamGuides', 'ExamPacks'],
    }),
    listExamPacks: builder.query<{ packs: SavedExamPack[] }, void>({
      query: () => '/exams/packs',
      providesTags: ['ExamPacks'],
    }),
    saveExamPack: builder.mutation<{ pack: SavedExamPack }, SaveExamPackInput>({
      query: (body) => ({ url: '/exams/packs', method: 'POST', body }),
      invalidatesTags: ['ExamPacks'],
    }),
    deleteExamPack: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/exams/packs/${encodeURIComponent(id)}`, method: 'DELETE' }),
      invalidatesTags: ['ExamPacks'],
    }),
    runWordAction: builder.mutation<WordActionResult, WordAction>({
      query: (body) => ({ url: '/words/actions', method: 'POST', body }),
      invalidatesTags: ['Words'],
    }),
  }),
})

export const {
  useListUsersQuery,
  useCreateUserMutation,
  useLoginAsMutation,
  useGetSessionQuery,
  useSaveSettingsMutation,
  useDeleteAccountMutation,
  useSignOutMutation,
  useListCategoriesQuery,
  useCreateCategoryMutation,
  useUpdateCategoryMutation,
  useDeleteCategoryMutation,
  useListSectionsQuery,
  useCreateSectionMutation,
  useUpdateSectionMutation,
  useDeleteSectionMutation,
  useReorderSectionsMutation,
  useListWordsQuery,
  useLazyListWordsQuery,
  useGetWordQuery,
  useCreateWordMutation,
  useUpdateWordMutation,
  useDeleteWordMutation,
  useRunWordActionMutation,
  useGenerateWordsMutation,
  useGeneratePersianOnlyMutation,
  useGeneratePersianBatchMutation,
  useGetCaptionsQuery,
  useLazyGetCaptionsQuery,
  useGetPlaylistQuery,
  useLazyGetPlaylistQuery,
  useListPlaylistsQuery,
  useSavePlaylistMutation,
  useImportPlaylistVideosMutation,
  useDeletePlaylistMutation,
  useGetYoutubeHomeQuery,
  useSearchYoutubeQuery,
  useLazySearchYoutubeQuery,
  useGetYoutubeSuggestionsQuery,
  useLazyGetYoutubeSuggestionsQuery,
  useListFollowedChannelsQuery,
  useResolveYoutubeChannelQuery,
  useLazyResolveYoutubeChannelQuery,
  useFollowChannelMutation,
  useFollowStarterChannelsMutation,
  useUnfollowChannelMutation,
  useGetYoutubeChannelQuery,
  useLazyGetYoutubeChannelQuery,
  useGetRelatedVideosQuery,
  useGetYoutubeHistoryQuery,
  useSaveWatchProgressMutation,
  useDeleteHistoryItemMutation,
  useClearWatchHistoryMutation,
  useListLibraryQuery,
  useCreateVideoGroupMutation,
  useRenameVideoGroupMutation,
  useDeleteVideoGroupMutation,
  useCreateLibraryVideoMutation,
  useUpdateLibraryVideoMutation,
  useDeleteLibraryVideoMutation,
  useReviewTextMutation,
  useSpeakReviewMutation,
  useExplainGrammarMutation,
  useListGrammarQuery,
  useGetGrammarQuery,
  useSaveGrammarMutation,
  useDeleteGrammarMutation,
  useGetBookCatalogQuery,
  useSearchBookCatalogQuery,
  useLazySearchBookCatalogQuery,
  useListBooksQuery,
  useAddGutenbergBookMutation,
  useImportBookMutation,
  useGetBookQuery,
  useGetBookChapterQuery,
  useLazyGetBookChapterQuery,
  useSearchBookQuery,
  useLazySearchBookQuery,
  useSaveBookProgressMutation,
  useAddBookHighlightMutation,
  useUpdateBookHighlightMutation,
  useDeleteBookHighlightMutation,
  useRemoveBookMutation,
  useTranslateTextMutation,
  useCompareWordsMutation,
  useExtractWordsMutation,
  useGenerateReadingTextMutation,
  useGenerateWritingPromptMutation,
  useGenerateSpeakingPromptMutation,
  useListSavedReadingTextsQuery,
  useGetSavedReadingTextQuery,
  useSaveReadingTextMutation,
  useDeleteReadingTextMutation,
  useGenerateExamGuideMutation,
  useGenerateExamQuestionsMutation,
  useListExamGuidesQuery,
  useGetExamGuideQuery,
  useSaveExamGuideMutation,
  useDeleteExamGuideMutation,
  useListExamPacksQuery,
  useSaveExamPackMutation,
  useDeleteExamPackMutation,
  useImportBackupMutation,
  useExportLibraryQuery,
  useLazyExportLibraryQuery,
  useImportCommitMutation,
  useImportRestoreMutation,
  useListExistingWordsQuery,
  useLazyListExistingWordsQuery,
} = apiSlice
