-- Saved grammar explanations. One row per saved tutor answer; the full AI
-- answer travels as JSON so the Saved tab renders without re-asking Gemini.
-- `user_id` is denormalised like every other table for single-clause auth.

CREATE TABLE grammar_explanations (
  id               TEXT PRIMARY KEY NOT NULL,
  user_id          TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  topic            TEXT NOT NULL,
  level            TEXT NOT NULL CHECK (level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  explanation_json TEXT NOT NULL,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);
CREATE INDEX grammar_explanations_user_idx ON grammar_explanations (user_id, updated_at);
