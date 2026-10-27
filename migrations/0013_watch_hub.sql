-- Watch hub: anonymous YouTube browsing history, followed channels and a tiny
-- D1 cache for channel/RSS payloads. Existing library and playlist rows gain
-- optional display metadata so cards can show real thumbnails and durations.

ALTER TABLE library_videos ADD COLUMN thumbnail_url TEXT;
ALTER TABLE library_videos ADD COLUMN channel_id TEXT;
ALTER TABLE library_videos ADD COLUMN channel_title TEXT;
ALTER TABLE library_videos ADD COLUMN duration_text TEXT;

ALTER TABLE saved_playlists ADD COLUMN thumbnail_url TEXT;
ALTER TABLE saved_playlists ADD COLUMN channel_id TEXT;
ALTER TABLE saved_playlists ADD COLUMN channel_title TEXT;
ALTER TABLE saved_playlists ADD COLUMN video_count_text TEXT;

ALTER TABLE video_captions ADD COLUMN meta_json TEXT;

CREATE TABLE followed_channels (
  id              TEXT PRIMARY KEY NOT NULL,
  user_id         TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  channel_id      TEXT NOT NULL,
  title           TEXT NOT NULL,
  handle          TEXT NOT NULL DEFAULT '',
  avatar_url      TEXT NOT NULL DEFAULT '',
  banner_url      TEXT NOT NULL DEFAULT '',
  description     TEXT NOT NULL DEFAULT '',
  subscriber_text TEXT NOT NULL DEFAULT '',
  category        TEXT NOT NULL DEFAULT 'other',
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  UNIQUE (user_id, channel_id)
);
CREATE INDEX followed_channels_user_idx ON followed_channels (user_id, created_at);

CREATE TABLE watch_history (
  id               TEXT PRIMARY KEY NOT NULL,
  user_id          TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  video_id         TEXT NOT NULL,
  title            TEXT NOT NULL,
  channel_id       TEXT,
  channel_title    TEXT NOT NULL DEFAULT '',
  thumbnail_url    TEXT NOT NULL,
  duration_text    TEXT,
  position_seconds INTEGER NOT NULL DEFAULT 0,
  duration_seconds INTEGER,
  watched_at       TEXT NOT NULL,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  UNIQUE (user_id, video_id)
);
CREATE INDEX watch_history_user_idx ON watch_history (user_id, watched_at);

-- Shared upstream cache (channel pages, related shelves, per-channel RSS).
-- Keys are namespaced by the repository, never derived from user input alone.
CREATE TABLE youtube_cache (
  cache_key    TEXT PRIMARY KEY NOT NULL,
  payload_json TEXT NOT NULL,
  fetched_at   TEXT NOT NULL
);
CREATE INDEX youtube_cache_fetched_idx ON youtube_cache (fetched_at);
