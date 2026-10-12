-- The Watch library: named groups (each backed by a real category) and the
-- videos inside them. Words learned from a video are filed into a section
-- named after the video, inside the group's category.

CREATE TABLE video_groups (
  id          TEXT PRIMARY KEY NOT NULL,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX video_groups_user_idx ON video_groups (user_id, created_at);

CREATE TABLE library_videos (
  id         TEXT PRIMARY KEY NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  group_id   TEXT NOT NULL REFERENCES video_groups (id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('youtube')),
  video_id   TEXT NOT NULL,
  title      TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, group_id, video_id)
);
CREATE INDEX library_videos_user_idx ON library_videos (user_id, created_at);
CREATE INDEX library_videos_group_idx ON library_videos (group_id, created_at);
