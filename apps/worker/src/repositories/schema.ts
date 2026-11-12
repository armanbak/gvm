/**
 * Drizzle table definitions. These mirror `/migrations/*.sql` exactly; the SQL
 * files are the source of truth for the schema and are applied by wrangler, while
 * Drizzle gives us typed, parameterised queries.
 */
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'

const timestamps = {
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  settingsJson: text('settings_json').notNull().default('{}'),
  ...timestamps,
})

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: text('expires_at').notNull(),
    ...timestamps,
  },
  (table) => [index('sessions_user_idx').on(table.userId)],
)

export const categories = sqliteTable(
  'categories',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (table) => [index('categories_user_idx').on(table.userId, table.sortOrder)],
)

export const sections = sqliteTable(
  'sections',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (table) => [index('sections_user_idx').on(table.userId, table.categoryId, table.sortOrder)],
)

export const words = sqliteTable(
  'words',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    lemma: text('lemma').notNull(),
    isImportant: integer('is_important').notNull().default(0),
    knownStatus: text('known_status').notNull().default('unknown'),
    cefrLevel: text('cefr_level'),
    notes: text('notes'),
    detailsJson: text('details_json').notNull().default('{}'),
    ...timestamps,
  },
  (table) => [
    index('words_user_created_idx').on(table.userId, table.createdAt),
    index('words_user_lemma_idx').on(table.userId, table.lemma),
    index('words_user_type_idx').on(table.userId, table.type),
  ],
)

export const sectionWords = sqliteTable(
  'section_words',
  {
    sectionId: text('section_id')
      .notNull()
      .references(() => sections.id, { onDelete: 'cascade' }),
    wordId: text('word_id')
      .notNull()
      .references(() => words.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (table) => [
    primaryKey({ columns: [table.sectionId, table.wordId] }),
    index('section_words_word_idx').on(table.wordId),
    index('section_words_user_idx').on(table.userId, table.sectionId),
  ],
)

export const categoryWords = sqliteTable(
  'category_words',
  {
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    wordId: text('word_id')
      .notNull()
      .references(() => words.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (table) => [
    primaryKey({ columns: [table.categoryId, table.wordId] }),
    index('category_words_word_idx').on(table.wordId),
    index('category_words_user_idx').on(table.userId, table.categoryId),
  ],
)

export const meanings = sqliteTable(
  'meanings',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    wordId: text('word_id')
      .notNull()
      .references(() => words.id, { onDelete: 'cascade' }),
    isMain: integer('is_main').notNull().default(0),
    persian: text('persian').notNull(),
    persianNote: text('persian_note'),
    germanExplanation: text('german_explanation').notNull(),
    preposition: text('preposition'),
    prepositionCase: text('preposition_case'),
    similarWordsJson: text('similar_words_json').notNull().default('[]'),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (table) => [
    index('meanings_word_idx').on(table.wordId, table.sortOrder),
    // The partial unique index `meanings_one_main_idx` (is_main = 1) lives only
    // in the SQL migration; it is a constraint, not something queries need.
  ],
)

export const examples = sqliteTable(
  'examples',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    meaningId: text('meaning_id')
      .notNull()
      .references(() => meanings.id, { onDelete: 'cascade' }),
    german: text('german').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (table) => [index('examples_meaning_idx').on(table.meaningId, table.sortOrder)],
)

export const apiUsage = sqliteTable(
  'api_usage',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bucket: text('bucket').notNull(),
    count: integer('count').notNull().default(0),
    ...timestamps,
  },
  (table) => [uniqueIndex('api_usage_user_bucket_idx').on(table.userId, table.bucket)],
)

export const grammarExplanations = sqliteTable(
  'grammar_explanations',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    topic: text('topic').notNull(),
    level: text('level').notNull(),
    explanationJson: text('explanation_json').notNull(),
    ...timestamps,
  },
  (table) => [index('grammar_explanations_user_idx').on(table.userId, table.updatedAt)],
)

/**
 * Cached YouTube transcripts, shared by every user: the same video serves
 * the whole library, so (unlike every other table) there is no `user_id`.
 */
export const videoCaptions = sqliteTable('video_captions', {
  videoId: text('video_id').primaryKey(),
  title: text('title').notNull(),
  captionsJson: text('captions_json').notNull(),
  metaJson: text('meta_json'),
  fetchedAt: text('fetched_at').notNull(),
})

/**
 * Watch-library groups. Each group is backed by a real category (created
 * together with it) so learned words file into normal sections; deleting
 * either side cascades to the group and its videos, never to the words.
 */
export const videoGroups = sqliteTable(
  'video_groups',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (table) => [index('video_groups_user_idx').on(table.userId, table.createdAt)],
)

/** Videos saved into a group: YouTube links with a user-chosen name. */
export const libraryVideos = sqliteTable(
  'library_videos',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    groupId: text('group_id')
      .notNull()
      .references(() => videoGroups.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    videoId: text('video_id').notNull(),
    title: text('title').notNull(),
    thumbnailUrl: text('thumbnail_url'),
    channelId: text('channel_id'),
    channelTitle: text('channel_title'),
    durationText: text('duration_text'),
    ...timestamps,
  },
  (table) => [
    index('library_videos_user_idx').on(table.userId, table.createdAt),
    index('library_videos_group_idx').on(table.groupId, table.createdAt),
    uniqueIndex('library_videos_user_group_video_idx').on(
      table.userId,
      table.groupId,
      table.videoId,
    ),
  ],
)

/**
 * Saved YouTube playlists: per-user references with an optional link to the
 * video group selected videos are imported into. Videos stay ephemeral
 * (fetched live with pagination) so huge playlists never flood the database.
 */
export const savedPlaylists = sqliteTable(
  'saved_playlists',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    playlistId: text('playlist_id').notNull(),
    title: text('title').notNull(),
    groupId: text('group_id').references(() => videoGroups.id, { onDelete: 'set null' }),
    thumbnailUrl: text('thumbnail_url'),
    channelId: text('channel_id'),
    channelTitle: text('channel_title'),
    videoCountText: text('video_count_text'),
    ...timestamps,
  },
  (table) => [
    index('saved_playlists_user_idx').on(table.userId, table.createdAt),
    uniqueIndex('saved_playlists_user_playlist_idx').on(table.userId, table.playlistId),
  ],
)

/** A public YouTube channel followed by one user; no Google account needed. */
export const followedChannels = sqliteTable(
  'followed_channels',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    channelId: text('channel_id').notNull(),
    title: text('title').notNull(),
    handle: text('handle').notNull().default(''),
    avatarUrl: text('avatar_url').notNull().default(''),
    bannerUrl: text('banner_url').notNull().default(''),
    description: text('description').notNull().default(''),
    subscriberText: text('subscriber_text').notNull().default(''),
    category: text('category').notNull().default('other'),
    ...timestamps,
  },
  (table) => [
    index('followed_channels_user_idx').on(table.userId, table.createdAt),
    uniqueIndex('followed_channels_user_channel_idx').on(table.userId, table.channelId),
  ],
)

/** Resume points for the Watch player, one row per user and video. */
export const watchHistory = sqliteTable(
  'watch_history',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    videoId: text('video_id').notNull(),
    title: text('title').notNull(),
    channelId: text('channel_id'),
    channelTitle: text('channel_title').notNull().default(''),
    thumbnailUrl: text('thumbnail_url').notNull(),
    durationText: text('duration_text'),
    positionSeconds: integer('position_seconds').notNull().default(0),
    durationSeconds: integer('duration_seconds'),
    watchedAt: text('watched_at').notNull(),
    ...timestamps,
  },
  (table) => [
    index('watch_history_user_idx').on(table.userId, table.watchedAt),
    uniqueIndex('watch_history_user_video_idx').on(table.userId, table.videoId),
  ],
)

/** Tiny shared cache for channel pages and RSS feeds (one row per key). */
export const youtubeCache = sqliteTable('youtube_cache', {
  cacheKey: text('cache_key').primaryKey(),
  payloadJson: text('payload_json').notNull(),
  fetchedAt: text('fetched_at').notNull(),
})

/**
 * FTS5 shadow of the words table. The words repository keeps it in sync on every
 * insert/update/delete; `word_id` is unindexed so it never participates in
 * token matching.
 */
export const wordsFts = sqliteTable('words_fts', {
  wordId: text('word_id'),
  lemma: text('lemma'),
  persian: text('persian'),
  german: text('german'),
  examples: text('examples'),
})

/** A book on one user's reading shelf; `bookKey` points at cached chapters. */
export const userBooks = sqliteTable(
  'user_books',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bookKey: text('book_key').notNull(),
    source: text('source').notNull(),
    sourceId: text('source_id'),
    title: text('title').notNull(),
    author: text('author').notNull().default(''),
    level: text('level'),
    description: text('description').notNull().default(''),
    coverUrl: text('cover_url'),
    chapterCount: integer('chapter_count').notNull().default(0),
    wordCount: integer('word_count').notNull().default(0),
    addedAt: text('added_at').notNull(),
    lastOpenedAt: text('last_opened_at'),
  },
  (table) => [
    index('user_books_user_idx').on(table.userId, table.lastOpenedAt),
    uniqueIndex('user_books_user_book_idx').on(table.userId, table.bookKey),
  ],
)

/** Shared title/author for cached books outside the curated catalogue. */
export const bookMeta = sqliteTable('book_meta', {
  bookKey: text('book_key').primaryKey(),
  title: text('title').notNull(),
  author: text('author').notNull().default(''),
})

/** Shared chapter cache: a public-domain book is fetched once for everyone. */
export const bookChapters = sqliteTable(
  'book_chapters',
  {
    bookKey: text('book_key').notNull(),
    chapterIndex: integer('chapter_index').notNull(),
    title: text('title').notNull().default(''),
    text: text('text').notNull(),
    wordCount: integer('word_count').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.bookKey, table.chapterIndex] })],
)

/** Resume point for one reader; one row per user and book. */
export const bookProgress = sqliteTable(
  'book_progress',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bookKey: text('book_key').notNull(),
    chapterIndex: integer('chapter_index').notNull().default(0),
    paragraphIndex: integer('paragraph_index').notNull().default(0),
    scrollRatio: real('scroll_ratio').notNull().default(0),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.bookKey] })],
)

/** A persisted reader highlight, anchored inside one paragraph block. */
export const bookHighlights = sqliteTable(
  'book_highlights',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bookKey: text('book_key').notNull(),
    chapterIndex: integer('chapter_index').notNull(),
    paragraphIndex: integer('paragraph_index').notNull(),
    startOffset: integer('start_offset').notNull(),
    endOffset: integer('end_offset').notNull(),
    text: text('text').notNull(),
    color: text('color').notNull().default('yellow'),
    note: text('note'),
    ...timestamps,
  },
  (table) => [
    index('book_highlights_user_book_idx').on(
      table.userId,
      table.bookKey,
      table.chapterIndex,
      table.paragraphIndex,
    ),
  ],
)

/** Saved exam theme guide: the whole validated AI answer as JSON. */
export const examGuides = sqliteTable(
  'exam_guides',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    provider: text('provider').notNull(),
    level: text('level').notNull(),
    guideJson: text('guide_json').notNull(),
    ...timestamps,
  },
  (table) => [index('exam_guides_user_idx').on(table.userId, table.updatedAt)],
)

/** Saved practice questions for one exam theme. */
export const examPacks = sqliteTable(
  'exam_packs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    guideId: text('guide_id').references(() => examGuides.id, { onDelete: 'set null' }),
    provider: text('provider').notNull(),
    level: text('level').notNull(),
    theme: text('theme').notNull(),
    packJson: text('pack_json').notNull(),
    ...timestamps,
  },
  (table) => [index('exam_packs_user_idx').on(table.userId, table.updatedAt)],
)

/** Saved AI reading passage plus the section that collects its tapped words. */
export const savedReadingTexts = sqliteTable(
  'saved_reading_texts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    level: text('level').notNull(),
    topic: text('topic').notNull().default(''),
    readingJson: text('reading_json').notNull(),
    sectionId: text('section_id')
      .notNull()
      .references(() => sections.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (table) => [index('saved_reading_texts_user_idx').on(table.userId, table.updatedAt)],
)
