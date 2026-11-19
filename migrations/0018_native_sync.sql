-- Native sync (Expo app). The server keeps last-write-wins metadata for every
-- synced row and a per-user change feed that devices pull from. Triggers keep
-- both current, so existing web routes need no changes: every insert, update
-- and delete (including cascaded deletes) is recorded automatically.
--
-- `entity_id` is the row id for single-column keys, or `a:b` for the two
-- category/section link tables. IDs are ULIDs and never contain a colon.

CREATE TABLE sync_meta (
  user_id    TEXT NOT NULL,
  entity     TEXT NOT NULL,
  entity_id  TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  device_id  TEXT NOT NULL DEFAULT 'web',
  deleted    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, entity, entity_id)
);
CREATE INDEX sync_meta_user_updated_idx ON sync_meta (user_id, updated_at);

CREATE TABLE sync_changes (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT NOT NULL,
  entity     TEXT NOT NULL,
  entity_id  TEXT NOT NULL,
  deleted    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX sync_changes_user_seq_idx ON sync_changes (user_id, seq);
CREATE INDEX sync_changes_created_idx ON sync_changes (created_at);

-- Backfill every row that already exists before the triggers were installed.

INSERT OR REPLACE INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
SELECT user_id, 'categories', id, updated_at, 'web', 0 FROM categories;
INSERT OR REPLACE INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
SELECT user_id, 'sections', id, updated_at, 'web', 0 FROM sections;
INSERT OR REPLACE INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
SELECT user_id, 'words', id, updated_at, 'web', 0 FROM words;
INSERT OR REPLACE INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
SELECT user_id, 'meanings', id, updated_at, 'web', 0 FROM meanings;
INSERT OR REPLACE INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
SELECT user_id, 'examples', id, updated_at, 'web', 0 FROM examples;
INSERT OR REPLACE INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
SELECT user_id, 'section_words', section_id || ':' || word_id, updated_at, 'web', 0 FROM section_words;
INSERT OR REPLACE INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
SELECT user_id, 'category_words', category_id || ':' || word_id, updated_at, 'web', 0 FROM category_words;
INSERT OR REPLACE INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
SELECT user_id, 'video_groups', id, updated_at, 'web', 0 FROM video_groups;
INSERT OR REPLACE INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
SELECT user_id, 'library_videos', id, updated_at, 'web', 0 FROM library_videos;
INSERT OR REPLACE INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
SELECT user_id, 'saved_playlists', id, updated_at, 'web', 0 FROM saved_playlists;
INSERT OR REPLACE INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
SELECT user_id, 'followed_channels', id, updated_at, 'web', 0 FROM followed_channels;
INSERT OR REPLACE INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
SELECT user_id, 'watch_history', id, updated_at, 'web', 0 FROM watch_history;
INSERT OR REPLACE INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
SELECT user_id, 'saved_reading_texts', id, updated_at, 'web', 0 FROM saved_reading_texts;

CREATE TRIGGER sync_categories_insert AFTER INSERT ON categories BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'categories', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'categories', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_categories_update AFTER UPDATE ON categories BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'categories', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'categories', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_categories_delete AFTER DELETE ON categories BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (OLD.user_id, 'categories', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (OLD.user_id, 'categories', OLD.id, OLD.updated_at, 'web', 1)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 1;
END;

CREATE TRIGGER sync_sections_insert AFTER INSERT ON sections BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'sections', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'sections', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_sections_update AFTER UPDATE ON sections BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'sections', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'sections', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_sections_delete AFTER DELETE ON sections BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (OLD.user_id, 'sections', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (OLD.user_id, 'sections', OLD.id, OLD.updated_at, 'web', 1)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 1;
END;

CREATE TRIGGER sync_words_insert AFTER INSERT ON words BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'words', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'words', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_words_update AFTER UPDATE ON words BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'words', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'words', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_words_delete AFTER DELETE ON words BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (OLD.user_id, 'words', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (OLD.user_id, 'words', OLD.id, OLD.updated_at, 'web', 1)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 1;
END;

CREATE TRIGGER sync_meanings_insert AFTER INSERT ON meanings BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'meanings', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'meanings', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_meanings_update AFTER UPDATE ON meanings BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'meanings', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'meanings', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_meanings_delete AFTER DELETE ON meanings BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (OLD.user_id, 'meanings', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (OLD.user_id, 'meanings', OLD.id, OLD.updated_at, 'web', 1)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 1;
END;

CREATE TRIGGER sync_examples_insert AFTER INSERT ON examples BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'examples', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'examples', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_examples_update AFTER UPDATE ON examples BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'examples', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'examples', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_examples_delete AFTER DELETE ON examples BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (OLD.user_id, 'examples', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (OLD.user_id, 'examples', OLD.id, OLD.updated_at, 'web', 1)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 1;
END;

CREATE TRIGGER sync_section_words_insert AFTER INSERT ON section_words BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'section_words', NEW.section_id || ':' || NEW.word_id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'section_words', NEW.section_id || ':' || NEW.word_id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_section_words_update AFTER UPDATE ON section_words BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'section_words', NEW.section_id || ':' || NEW.word_id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'section_words', NEW.section_id || ':' || NEW.word_id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_section_words_delete AFTER DELETE ON section_words BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (OLD.user_id, 'section_words', OLD.section_id || ':' || OLD.word_id, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (OLD.user_id, 'section_words', OLD.section_id || ':' || OLD.word_id, OLD.updated_at, 'web', 1)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 1;
END;

CREATE TRIGGER sync_category_words_insert AFTER INSERT ON category_words BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'category_words', NEW.category_id || ':' || NEW.word_id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'category_words', NEW.category_id || ':' || NEW.word_id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_category_words_update AFTER UPDATE ON category_words BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'category_words', NEW.category_id || ':' || NEW.word_id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'category_words', NEW.category_id || ':' || NEW.word_id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_category_words_delete AFTER DELETE ON category_words BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (OLD.user_id, 'category_words', OLD.category_id || ':' || OLD.word_id, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (OLD.user_id, 'category_words', OLD.category_id || ':' || OLD.word_id, OLD.updated_at, 'web', 1)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 1;
END;

CREATE TRIGGER sync_video_groups_insert AFTER INSERT ON video_groups BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'video_groups', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'video_groups', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_video_groups_update AFTER UPDATE ON video_groups BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'video_groups', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'video_groups', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_video_groups_delete AFTER DELETE ON video_groups BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (OLD.user_id, 'video_groups', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (OLD.user_id, 'video_groups', OLD.id, OLD.updated_at, 'web', 1)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 1;
END;

CREATE TRIGGER sync_library_videos_insert AFTER INSERT ON library_videos BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'library_videos', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'library_videos', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_library_videos_update AFTER UPDATE ON library_videos BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'library_videos', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'library_videos', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_library_videos_delete AFTER DELETE ON library_videos BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (OLD.user_id, 'library_videos', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (OLD.user_id, 'library_videos', OLD.id, OLD.updated_at, 'web', 1)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 1;
END;

CREATE TRIGGER sync_saved_playlists_insert AFTER INSERT ON saved_playlists BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'saved_playlists', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'saved_playlists', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_saved_playlists_update AFTER UPDATE ON saved_playlists BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'saved_playlists', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'saved_playlists', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_saved_playlists_delete AFTER DELETE ON saved_playlists BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (OLD.user_id, 'saved_playlists', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (OLD.user_id, 'saved_playlists', OLD.id, OLD.updated_at, 'web', 1)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 1;
END;

CREATE TRIGGER sync_followed_channels_insert AFTER INSERT ON followed_channels BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'followed_channels', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'followed_channels', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_followed_channels_update AFTER UPDATE ON followed_channels BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'followed_channels', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'followed_channels', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_followed_channels_delete AFTER DELETE ON followed_channels BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (OLD.user_id, 'followed_channels', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (OLD.user_id, 'followed_channels', OLD.id, OLD.updated_at, 'web', 1)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 1;
END;

CREATE TRIGGER sync_watch_history_insert AFTER INSERT ON watch_history BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'watch_history', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'watch_history', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_watch_history_update AFTER UPDATE ON watch_history BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'watch_history', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'watch_history', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_watch_history_delete AFTER DELETE ON watch_history BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (OLD.user_id, 'watch_history', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (OLD.user_id, 'watch_history', OLD.id, OLD.updated_at, 'web', 1)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 1;
END;

CREATE TRIGGER sync_saved_reading_texts_insert AFTER INSERT ON saved_reading_texts BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'saved_reading_texts', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'saved_reading_texts', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_saved_reading_texts_update AFTER UPDATE ON saved_reading_texts BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (NEW.user_id, 'saved_reading_texts', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (NEW.user_id, 'saved_reading_texts', NEW.id, NEW.updated_at, 'web', 0)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 0;
END;

CREATE TRIGGER sync_saved_reading_texts_delete AFTER DELETE ON saved_reading_texts BEGIN
  INSERT INTO sync_changes (user_id, entity, entity_id, deleted, created_at)
  VALUES (OLD.user_id, 'saved_reading_texts', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
  VALUES (OLD.user_id, 'saved_reading_texts', OLD.id, OLD.updated_at, 'web', 1)
  ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
    updated_at = excluded.updated_at,
    device_id = 'web',
    deleted = 1;
END;
