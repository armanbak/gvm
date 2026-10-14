-- Saved YouTube playlists: a lightweight per-user reference to a playlist,
-- optionally linked to a video group so selected videos can be imported into
-- the Watch library. Videos themselves stay ephemeral (fetched live with
-- pagination) because large playlists would otherwise flood the database.

CREATE TABLE saved_playlists (
  id          TEXT PRIMARY KEY NOT NULL,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  playlist_id TEXT NOT NULL,
  title       TEXT NOT NULL,
  group_id    TEXT REFERENCES video_groups (id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  UNIQUE (user_id, playlist_id)
);
CREATE INDEX saved_playlists_user_idx ON saved_playlists (user_id, created_at);
