-- Cached YouTube transcripts. One row per video, shared by every user:
-- the same captions serve the whole library, so unlike every other table
-- this one is deliberately NOT scoped by `user_id`.

CREATE TABLE video_captions (
  video_id   TEXT PRIMARY KEY NOT NULL,
  title      TEXT NOT NULL,
  captions_json TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);
