-- Wortschatz core schema. Every table except `users` carries `user_id` and every
-- query filters by it; `user_id` is denormalised onto the join/child tables so a
-- single WHERE clause is enough to prove authorisation.

CREATE TABLE users (
  id            TEXT PRIMARY KEY NOT NULL,
  name          TEXT NOT NULL UNIQUE,
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE TABLE sessions (
  id         TEXT PRIMARY KEY NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE categories (
  id         TEXT PRIMARY KEY NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  color      TEXT NOT NULL CHECK (color IN
    ('slate', 'indigo', 'teal', 'sage', 'sand', 'clay', 'rose', 'plum')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX categories_user_idx ON categories (user_id, sort_order);

CREATE TABLE sections (
  id          TEXT PRIMARY KEY NOT NULL,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX sections_user_idx ON sections (user_id, category_id, sort_order);

CREATE TABLE words (
  id            TEXT PRIMARY KEY NOT NULL,
  user_id       TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type          TEXT NOT NULL CHECK (type IN
    ('noun', 'verb', 'phrase', 'adjective', 'adverb', 'other')),
  lemma         TEXT NOT NULL,
  is_important  INTEGER NOT NULL DEFAULT 0,
  known_status  TEXT NOT NULL DEFAULT 'unknown'
                  CHECK (known_status IN ('unknown', 'known')),
  cefr_level    TEXT CHECK (cefr_level IS NULL OR
                  cefr_level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  notes         TEXT,
  details_json  TEXT NOT NULL DEFAULT '{}',
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX words_user_updated_idx ON words (user_id, updated_at);
CREATE INDEX words_user_lemma_idx ON words (user_id, lemma);
CREATE INDEX words_user_type_idx ON words (user_id, type);

CREATE TABLE section_words (
  section_id  TEXT NOT NULL REFERENCES sections (id) ON DELETE CASCADE,
  word_id     TEXT NOT NULL REFERENCES words (id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (section_id, word_id)
);
CREATE INDEX section_words_word_idx ON section_words (word_id);
CREATE INDEX section_words_user_idx ON section_words (user_id, section_id);

CREATE TABLE meanings (
  id                 TEXT PRIMARY KEY NOT NULL,
  user_id            TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  word_id            TEXT NOT NULL REFERENCES words (id) ON DELETE CASCADE,
  is_main            INTEGER NOT NULL DEFAULT 0,
  persian            TEXT NOT NULL,
  persian_note       TEXT,
  german_explanation TEXT NOT NULL,
  preposition        TEXT,
  preposition_case   TEXT CHECK (preposition_case IS NULL OR
                       preposition_case IN ('akkusativ', 'dativ')),
  sort_order         INTEGER NOT NULL DEFAULT 0,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);
CREATE INDEX meanings_word_idx ON meanings (word_id, sort_order);
-- Enforces "exactly one main meaning per word" at the storage layer too.
CREATE UNIQUE INDEX meanings_one_main_idx ON meanings (word_id) WHERE is_main = 1;

CREATE TABLE examples (
  id         TEXT PRIMARY KEY NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  meaning_id TEXT NOT NULL REFERENCES meanings (id) ON DELETE CASCADE,
  german     TEXT NOT NULL,
  persian    TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX examples_meaning_idx ON examples (meaning_id, sort_order);

-- Per-user counters for the AI panel (optional telemetry, never a source of truth).
CREATE TABLE api_usage (
  id         TEXT PRIMARY KEY NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  bucket     TEXT NOT NULL,
  count      INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, bucket)
);

-- Full-text search over lemma, Persian meaning, German explanation and examples.
-- Kept in sync by the words repository; `word_id` is unindexed so it can be used
-- as a join key without participating in token matching.
CREATE VIRTUAL TABLE words_fts USING fts5 (
  word_id UNINDEXED,
  lemma,
  persian,
  german,
  examples,
  tokenize = 'unicode61 remove_diacritics 2'
);
