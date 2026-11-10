-- Exam preparation: saved AI theme guides and their question sets. The whole
-- validated answer travels as JSON so reopening a guide never calls Gemini.

CREATE TABLE exam_guides (
  id          TEXT PRIMARY KEY NOT NULL,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  provider    TEXT NOT NULL CHECK (provider IN ('goethe', 'osd')),
  level       TEXT NOT NULL CHECK (level IN ('A2', 'B1', 'B2', 'C1')),
  guide_json  TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX exam_guides_user_idx ON exam_guides (user_id, updated_at);

CREATE TABLE exam_packs (
  id          TEXT PRIMARY KEY NOT NULL,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  guide_id    TEXT REFERENCES exam_guides (id) ON DELETE SET NULL,
  provider    TEXT NOT NULL CHECK (provider IN ('goethe', 'osd')),
  level       TEXT NOT NULL CHECK (level IN ('A2', 'B1', 'B2', 'C1')),
  theme       TEXT NOT NULL,
  pack_json   TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX exam_packs_user_idx ON exam_packs (user_id, updated_at);
