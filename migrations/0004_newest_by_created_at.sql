-- "Newest" means insertion order, so the list query sorts by `created_at`.
-- The old `(user_id, updated_at)` index would no longer serve that sort.
DROP INDEX IF EXISTS words_user_updated_idx;
CREATE INDEX IF NOT EXISTS words_user_created_idx ON words (user_id, created_at);
