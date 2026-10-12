-- Confusable close words per meaning, stored as JSON (like `details_json` on
-- words): an array of { "word", "differenceFa" } shown as "Don't confuse
-- with". Existing rows default to an empty array.

ALTER TABLE meanings ADD COLUMN similar_words_json TEXT NOT NULL DEFAULT '[]';
