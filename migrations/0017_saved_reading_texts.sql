-- Saved AI reading texts. The validated passage and its questions travel as
-- JSON; each saved text owns a section so tapped words can be filed into that
-- text's own library shelf. Deleting the section (or its category) removes the
-- saved text too, but words are never touched.

CREATE TABLE saved_reading_texts (
  id           TEXT PRIMARY KEY NOT NULL,
  user_id      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  level        TEXT NOT NULL CHECK (level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  topic        TEXT NOT NULL DEFAULT '',
  reading_json TEXT NOT NULL,
  section_id   TEXT NOT NULL REFERENCES sections (id) ON DELETE CASCADE,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX saved_reading_texts_user_idx ON saved_reading_texts (user_id, updated_at);
