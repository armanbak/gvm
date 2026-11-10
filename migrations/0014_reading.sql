-- Reading room: a per-user shelf, shared chapter cache, resume points and
-- server-synced highlights. Gutenberg chapters are cached once for every user;
-- uploaded books use a per-user key and are private to that account.

CREATE TABLE user_books (
  id             TEXT PRIMARY KEY NOT NULL,
  user_id        TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  book_key       TEXT NOT NULL,
  source         TEXT NOT NULL CHECK (source IN ('gutenberg', 'upload')),
  source_id      TEXT,
  title          TEXT NOT NULL,
  author         TEXT NOT NULL DEFAULT '',
  level          TEXT CHECK (level IS NULL OR level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  description    TEXT NOT NULL DEFAULT '',
  cover_url      TEXT,
  chapter_count  INTEGER NOT NULL DEFAULT 0,
  word_count     INTEGER NOT NULL DEFAULT 0,
  added_at       TEXT NOT NULL,
  last_opened_at TEXT,
  UNIQUE (user_id, book_key)
);
CREATE INDEX user_books_user_idx ON user_books (user_id, last_opened_at);

-- Shared metadata for books that are not in the curated catalogue. Gutenberg
-- chapters are cached for everyone, so the title/author must be too.
CREATE TABLE book_meta (
  book_key  TEXT PRIMARY KEY NOT NULL,
  title     TEXT NOT NULL,
  author    TEXT NOT NULL DEFAULT ''
);

CREATE TABLE book_chapters (
  book_key      TEXT NOT NULL,
  chapter_index INTEGER NOT NULL,
  title         TEXT NOT NULL DEFAULT '',
  text          TEXT NOT NULL,
  word_count    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (book_key, chapter_index)
);

CREATE TABLE book_progress (
  user_id         TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  book_key        TEXT NOT NULL,
  chapter_index   INTEGER NOT NULL DEFAULT 0,
  paragraph_index INTEGER NOT NULL DEFAULT 0,
  scroll_ratio    REAL NOT NULL DEFAULT 0,
  updated_at      TEXT NOT NULL,
  PRIMARY KEY (user_id, book_key)
);

CREATE TABLE book_highlights (
  id              TEXT PRIMARY KEY NOT NULL,
  user_id         TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  book_key        TEXT NOT NULL,
  chapter_index   INTEGER NOT NULL,
  paragraph_index INTEGER NOT NULL,
  start_offset    INTEGER NOT NULL,
  end_offset      INTEGER NOT NULL,
  text            TEXT NOT NULL,
  color           TEXT NOT NULL DEFAULT 'yellow',
  note            TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  CHECK (end_offset > start_offset)
);
CREATE INDEX book_highlights_user_book_idx
  ON book_highlights (user_id, book_key, chapter_index, paragraph_index);
