-- Podcast episodes. Each episode owns a library section (created with it), so
-- words generated from its transcript stay filed under the episode itself.

CREATE TABLE episodes (
  id                TEXT PRIMARY KEY NOT NULL,
  user_id           TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title             TEXT NOT NULL,
  show_name         TEXT,
  spotify_episode_id TEXT,
  audio_url         TEXT,
  transcript        TEXT,
  section_id        TEXT NOT NULL REFERENCES sections (id) ON DELETE CASCADE,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX episodes_user_idx ON episodes (user_id, created_at);
CREATE UNIQUE INDEX episodes_user_spotify_idx ON episodes (user_id, spotify_episode_id);
