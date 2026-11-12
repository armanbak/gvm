-- Words can now belong directly to a category, not only through one of its
-- sections. Category views read the union of both relations; deleting either
-- folder drops only these links, never the word itself.

CREATE TABLE category_words (
  category_id TEXT NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
  word_id     TEXT NOT NULL REFERENCES words (id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (category_id, word_id)
);
CREATE INDEX category_words_word_idx ON category_words (word_id);
CREATE INDEX category_words_user_idx ON category_words (user_id, category_id);
